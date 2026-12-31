import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  readFileSync as read,
  writeFileSync as write,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { chromium, firefox, webkit } from "@playwright/test";
import { preview } from "vite";
import { PDFDocument, PDFName, PDFNumber, degrees, rgb } from "pdf-lib";
import {
  makeRequest,
  checkPlacement,
  textWarning,
} from "./signature-fields.js";
import {
  loadEditable,
  loadRequest,
  documentAccess,
  documentWarnings,
  readSignatureForm,
} from "./document-session.js";
import {
  inspectIdentity,
  signRequest,
  verifyOutput,
} from "./certificate-signing.js";

const browserOnly = process.argv.includes("--browser-only");
const dir = mkdtempSync(join(tmpdir(), "nubo-signatures-"));
const pass = randomUUID();
function fixture(id = "test", purpose, subject) {
  const options = {
    cwd: dir,
    input: pass + "\n",
    stdio: ["pipe", "pipe", "pipe"],
  };
  execFileSync(
    "openssl",
    [
      "req",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-x509",
      "-days",
      "1",
      "-subj",
      subject
        ? "/CN=" + subject
        : id === "test"
          ? "/CN=Nubo Synthetic Signer"
          : "/CN=Synthetic Witness",
      ...(purpose ? ["-addext", "extendedKeyUsage=" + purpose] : []),
      "-addext",
      "basicConstraints=critical,CA:FALSE",
      "-addext",
      "keyUsage=critical,digitalSignature,nonRepudiation",
      "-keyout",
      id + ".key",
      "-out",
      id + ".crt",
    ],
    options,
  );
  execFileSync(
    "openssl",
    [
      "pkcs12",
      "-export",
      "-in",
      id + ".crt",
      "-inkey",
      id + ".key",
      "-out",
      id + ".p12",
      "-passout",
      "stdin",
    ],
    options,
  );
  return read(join(dir, id + ".p12"));
}
function verifyIndependent(data, complete = false) {
  write(join(dir, "result.pdf"), data);
  execFileSync("qpdf", ["--check", "result.pdf"], { cwd: dir });
  const result = execFileSync("pdfsig", ["-nocert", "result.pdf"], {
    cwd: dir,
    encoding: "utf8",
  });
  assert.match(result, /Signature Validation: Signature is Valid/);
  assert.match(result, /Total document signed/);
  assert.match(result, /ETSI\.CAdES\.detached/);
  if (complete) {
    assert.equal(
      result.match(/Signature Validation: Signature is Valid/g)?.length,
      2,
    );
    assert.doesNotMatch(result, /field is not signed/i);
  } else assert.match(result, /not signed/i);
}
async function purposeMatrix(request) {
  const cases = [
    ["client", "clientAuth", true],
    ["mail", "emailProtection", true],
    ["both", "clientAuth,emailProtection", true],
    ["doc", "1.3.6.1.5.5.7.3.36", false],
    ["explicit", "serverAuth,1.3.6.1.5.5.7.3.36", false],
    ["any", "2.5.29.37.0", null],
    ["tls-client", "clientAuth,serverAuth", null],
    ["adobe", "1.2.840.113583.1.1.5", null],
    ["ms", "1.3.6.1.4.1.311.10.3.12", null],
    ["critical", "critical,clientAuth", null],
  ];
  for (const [id, purpose, warn] of cases) {
    const parsed = inspectIdentity(fixture(id, purpose), pass);
    if (warn === null) {
      await assert.rejects(parsed, /purpose/);
      continue;
    }
    const identity = await parsed;
    assert.equal(!!identity.summary.purposeNotice, warn);
    const output = await signRequest(request, "NuboSign_2", identity);
    verifyIndependent(output);
  }
  console.log(
    "Purpose matrix passed, including client and email compatibility and TLS-only refusal",
  );
}

async function mixedSignatures(first) {
  fixture("partner", undefined, "External Test Signer");
  const third = await inspectIdentity(
    fixture("third", undefined, "Last Test Signer"),
    pass,
  );
  function python(action, count = "") {
    execFileSync(
      "python3",
      ["scripts/check-mixed-signatures.py", dir, action, String(count)],
      { stdio: "inherit" },
    );
  }
  for (const externalFirst of [true, false]) {
    const source = await PDFDocument.create();
    source.addPage([612, 792]).drawText("Example only");
    source.setTitle("Fictional sample");
    const specs = [
      { label: "Reviewer", x: 0.35, y: 0.61, page: 1 },
      { label: "Witness", x: 0.35, y: 0.82, page: 1 },
    ];
    if (!externalFirst)
      specs.push({ label: "Approval", x: 0.35, y: 0.42, page: 1 });
    const request = await makeRequest(await source.save(), specs);
    const before = externalFirst
      ? request
      : await signRequest(request, "NuboSign_1", first);
    write(join(dir, "in.pdf"), before);
    if (!externalFirst) {
      python("rotate");
      const edited = read(join(dir, "out.pdf"));
      assert.equal((await documentAccess(edited)).pendingSignatures, undefined);
      await assert.rejects(signRequest(edited, "NuboSign_3", third));
    }
    python("append");
    const external = read(join(dir, "out.pdf"));
    const state = await documentAccess(external);
    assert.ok(
      state.readOnly && state.pendingSignatures,
      "Supported pyHanko update must be eligible",
    );
    const mixed = await signRequest(
      external,
      externalFirst ? "NuboSign_1" : "NuboSign_3",
      third,
    );
    assert.deepEqual(
      mixed.subarray(0, external.length),
      Uint8Array.from(external),
    );
    const final = await documentAccess(mixed);
    assert.ok(final.readOnly && !final.pendingSignatures);
    assert.equal(final.signatureSummary.length, specs.length);
    assert.equal(final.signatureSummary[1].holder, "External Test Signer");
    await assert.rejects(signRequest(mixed, "NuboSign_1", first));
    write(join(dir, "mixed.pdf"), mixed);
    execFileSync("qpdf", ["--check", "mixed.pdf"], { cwd: dir });
    const checks = execFileSync("pdfsig", ["-nocert", "mixed.pdf"], {
      cwd: dir,
      encoding: "utf8",
    });
    assert.equal(
      checks.match(/Signature Validation: Signature is Valid/g)?.length,
      specs.length,
    );
    python("verify", specs.length);
  }
}

async function documentTests(pfx) {
  const doc = await PDFDocument.create();
  const fields = [];
  for (const angle of [0, 90, 180, 270]) {
    const page = doc.addPage([600, 800]);
    page.setCropBox(35, 52, 510, 700);
    page.setRotation(degrees(angle));
    fields.push({
      label: "Revisão " + angle,
      page: fields.length + 1,
      x: 0.6,
      y: 0.7,
    });
  }
  const bytes = await doc.save();
  await assert.rejects(
    makeRequest(bytes, [fields[0], { ...fields[0], label: "Other" }]),
    /away from/,
  );
  await assert.rejects(makeRequest(bytes, [fields[0], fields[0]]), /different/);
  assert.throws(
    () => checkPlacement(doc, [fields[0]], fields[0]),
    /Move this field/,
  );
  const items = [
    {
      str: "Clause",
      transform: [10, 0, 0, 10, 20, 20],
      width: 50,
      fontName: "f",
    },
  ];
  const textDoc = {
    getPage: async () => ({
      getTextContent: async () => ({ items, styles: { f: {} } }),
    }),
  };
  assert.match(await textWarning(textDoc, 1, [22, 20, 60, 30]), /cover text/);
  assert.equal(await textWarning(textDoc, 1, [100, 100, 120, 120]), "");
  doc.catalog.set(PDFName.of("OCProperties"), doc.context.obj({}));
  doc.catalog.set(PDFName.of("OpenAction"), doc.context.obj({ S: "URI" }));
  doc.catalog.set(
    PDFName.of("TestHidden"),
    doc.context.obj({ F: 2, Rect: [0, 0, 10, 10] }),
  );
  assert.equal(documentWarnings(doc).length, 3);
  doc
    .getPage(0)
    .node.addAnnot(
      doc.context.register(
        doc.context.obj({ Subtype: "Text", Rect: [-10, -10, 2, 2] }),
      ),
    );
  doc.getForm().createTextField("Address");
  assert.match(documentWarnings(doc).join(" "), /interactive form/);
  assert.match(documentWarnings(doc).join(" "), /outside the visible/);
  const missing = await PDFDocument.load(bytes);
  const form = missing.catalog.getOrCreateAcroForm().dict;
  form.delete(PDFName.of("Fields"));
  const fromEmpty = await makeRequest(
    await missing.save({ updateFieldAppearances: false }),
    [fields[0]],
  );
  assert.equal((await loadRequest(fromEmpty)).fields.length, 1);
  missing
    .getPage(0)
    .node.addAnnot(
      missing.context.register(
        missing.context.obj({ Subtype: "Widget", Rect: [55, 55, 65, 65] }),
      ),
    );
  await assert.rejects(
    makeRequest(await missing.save({ updateFieldAppearances: false }), [
      fields[0],
    ]),
    /incomplete form/,
  );
  const request = await makeRequest(bytes, fields);
  const info = await loadRequest(request);
  assert.equal(info.fields.length, 4);
  assert.equal(
    info.pdf.catalog
      .getAcroForm()
      .dict.lookup(PDFName.of("SigFlags"))
      .asNumber(),
    3,
  );
  assert.equal((await documentAccess(request)).pendingSignatures.length, 4);
  await assert.rejects(
    makeRequest(bytes, Array(13).fill(fields[0])),
    /1 to 12/,
  );
  for (const f of info.fields) {
    assert.ok(
      f.rect[0] >= 35 &&
        f.rect[1] >= 52 &&
        f.rect[2] <= 545 &&
        f.rect[3] <= 752,
    );
  }
  await assert.rejects(loadEditable(request), /signatures/);
  await assert.rejects(
    inspectIdentity(Uint8Array.from(pfx), "bad-password"),
    /Cannot open/,
  );
  await assert.rejects(
    inspectIdentity(Uint8Array.from(fixture("tls", "serverAuth")), pass),
    /purpose/,
  );
  const identity = await inspectIdentity(Uint8Array.from(pfx), pass);
  assert.match(identity.summary.chainNotice, /Self-issued/);
  await purposeMatrix(request);

  if (process.argv.includes("--cosign")) {
    execFileSync("python3", ["scripts/test_certificate_chain.py", dir], {
      input: pass,
    });
    const incomplete = await inspectIdentity(
      read(join(dir, "incomplete.pfx")),
      pass,
    );
    assert.match(
      incomplete.summary.chainNotice,
      /issuer certificate is missing/,
    );
    const long = await inspectIdentity(read(join(dir, "long.pfx")), pass);
    assert.match(long.summary.chainNotice, /before a root/);
    for (const [id, pattern] of [
      ["wrong-issuer", /name matches/],
      ["gap", /higher issuer/],
      ["with-root", /links match a self-signed root/],
    ]) {
      const check = await inspectIdentity(read(join(dir, id + ".pfx")), pass);
      assert.match(check.summary.chainNotice, pattern);
    }
    await mixedSignatures(identity);

    assert.ok(
      long.signer.certificateChain.reduce((sum, c) => sum + c.length, 0) >
        16384,
    );
    const signed = await signRequest(request, "NuboSign_1", long);
    verifyIndependent(signed);
    execFileSync(
      "python3",
      ["scripts/test_certificate_chain.py", dir, "check"],
      { stdio: "inherit" },
    );
  }
  await assert.rejects(signRequest(request, "Missing", identity));
  await assert.rejects(
    signRequest(request, "NuboSign_1", { ...identity, end: 0 }),
  );
  const now = Date.now;
  try {
    Date.now = () => identity.end + 1;
    await assert.rejects(
      inspectIdentity(Uint8Array.from(pfx), pass),
      /validity dates/,
    );
  } finally {
    Date.now = now;
  }
  const result = await signRequest(request, "NuboSign_4", identity);
  verifyIndependent(result);
  assert.equal((await documentAccess(result)).signatureDetected, true);
  await assert.rejects(loadRequest(result));
  assert.equal(
    (await documentAccess(result)).pendingSignatures.filter((f) => !f.signed)
      .length,
    3,
  );
  await assert.rejects(signRequest(result, "NuboSign_4", identity));
  const next = await signRequest(result, "NuboSign_1", identity);
  const third = await signRequest(next, "NuboSign_2", identity);
  assert.equal(
    (await documentAccess(third)).pendingSignatures.filter((f) => !f.signed)
      .length,
    1,
  );
  const trailing = Buffer.concat([next, Buffer.from("\n")]);
  assert.equal((await documentAccess(trailing)).pendingSignatures, undefined);
  await assert.rejects(signRequest(trailing, "NuboSign_3", identity));
  const changed = Uint8Array.from(result);
  changed[7] = changed[7] === 55 ? 54 : 55;
  assert.equal((await documentAccess(changed)).pendingSignatures, undefined);
  await assert.rejects(signRequest(changed, "NuboSign_3", identity));
  await assert.rejects(loadEditable(result));
  await assert.rejects(
    verifyOutput(
      result.subarray(0, -1),
      request,
      info,
      "NuboSign_4",
      identity.signer.certificate,
    ),
  );
  info.pdf.catalog.set(PDFName.of("AA"), info.pdf.context.obj({}));
  await assert.rejects(
    loadRequest(await info.pdf.save({ updateFieldAppearances: false })),
  );
  info.pdf.catalog.delete(PDFName.of("AA"));
  const locked = info.pdf.getForm().getFields()[0].acroField.dict;
  locked.set(PDFName.of("Ff"), PDFNumber.of(3));
  const unsupported = await info.pdf.save({ updateFieldAppearances: false });
  assert.equal((await documentAccess(unsupported)).readOnly, true);
  await assert.rejects(loadRequest(unsupported));
  console.log(
    "Field limits, rotated crops, invalid password, CMS verification, Poppler, qpdf and read-only checks passed",
  );
}
async function flow(engine, pfx) {
  const browser = await engine.launch({
    executablePath:
      engine === chromium
        ? process.env.CHROMIUM
        : process.env.NUBO_TEST_BROWSER,
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1200, height: 840 },
    });
    page.setDefaultTimeout(15000);
    const errors = [];
    let discard = 0;
    page.on("dialog", async (dialog) => {
      if (dialog.message().startsWith("Discard the signature")) {
        discard++;
        await dialog.dismiss();
      } else if (dialog.message().includes("Add this field anyway"))
        await dialog.accept();
      else {
        errors.push("Unexpected prompt");
        await dialog.dismiss();
      }
    });
    const origin = "http://127.0.0.1:5366";
    page.on("pageerror", (e) => errors.push(e.message));
    page.context().on("request", (r) => {
      if (
        /^https?:/.test(r.url()) &&
        (r.method() !== "GET" || new URL(r.url()).origin !== origin)
      )
        errors.push("Unexpected request");
    });
    const button = (name) => page.getByRole("button", { name, exact: true });
    const click = (name) => button(name).click();
    const download = async (name) => {
      const event = page.waitForEvent("download");
      await click(name);
      return read(await (await event).path());
    };
    const open = (name, buffer) =>
      page
        .locator("header input[type=file]")
        .setInputFiles({ name, buffer, mimeType: "application/pdf" });
    await page.goto(origin + "/editor.html");
    await click("Reader settings");
    await page.getByText(/Offline ready/).waitFor();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await page.context().setOffline(true);
    await page.reload();
    await click("Tools");
    await page.getByText("Digital signatures", { exact: true }).click();
    await page.getByLabel("Signer name or role").fill("Revisão");
    await click("Next preview page");
    await page
      .locator(".request-preview canvas")
      .click({ position: { x: 70, y: 140 } });
    await click("Add required field");
    await page.locator(".field-row").first().waitFor();
    await click("Close tools");
    assert.equal(discard, 1);
    await page.getByLabel("Signer name or role").fill("Overlapping");
    await page
      .locator(".request-preview canvas")
      .click({ position: { x: 70, y: 140 } });
    await click("Add required field");
    await page.getByText(/Move this field away/).waitFor();
    await click("Previous preview page");
    await page.getByLabel("Signer name or role").fill("Witness");
    await click("Add required field");
    const request = await download("Download request");
    assert.deepEqual(
      (await loadRequest(request)).fields.map((f) => f.page),
      [2, 1],
    );
    await click("Close tools");
    await open("Test-request.pdf", request);
    await click("Sign with certificate");
    assert.equal(await button("Tools").count(), 0);
    const cert = async (password, buffer = pfx) => {
      await page.getByLabel("Certificate file").setInputFiles({
        name: "test.p12",
        buffer,
        mimeType: "application/x-pkcs12",
      });
      await page.getByLabel("Certificate password").fill(password);
      await click("Review certificate");
    };
    await cert("wrong");
    await page.getByText(/Cannot open this certificate/).waitFor();
    assert.equal(
      await page.getByLabel("Certificate password").inputValue(),
      "",
    );
    await cert(pass);
    await click("Forget certificate");
    assert.equal(await button("Sign and download").count(), 0);
    await cert(pass);
    await page.getByText("Nubo Synthetic Signer").first().waitFor();
    assert.ok(await button("Sign and download").isDisabled());
    await page.getByLabel(/I reviewed this document/).check();
    await page.getByLabel(/Show the certificate name/).check();
    assert.ok(await button("Sign and download").isDisabled());
    await page.getByLabel(/I reviewed this document/).check();
    const output = await download("Sign and download");
    if (!browserOnly) verifyIndependent(output);
    if (process.argv.includes("--cosign"))
      execFileSync("python3", ["scripts/check-cosign.py", dir], {
        stdio: "inherit",
      });
    await click("Close tools");
    await open("Signed.pdf", output);
    await button("Sign with certificate").waitFor();
    assert.deepEqual(await download("Save copy"), output);
    await click("Sign with certificate");
    await page.getByText(/Earlier signatures/).waitFor();
    assert.equal(await page.locator("select option").count(), 1);
    await cert(
      pass,
      fixture(
        "witness",
        "clientAuth,emailProtection",
        "Synthetic Witness 000.000.000-00",
      ),
    );
    await page
      .getByText(/without an explicit document signing purpose/)
      .waitFor();
    await page.waitForFunction(
      () => document.activeElement?.textContent === "Review the certificate",
    );
    assert.ok(
      !(await page.locator("dialog[open]").innerText()).includes(
        "000.000.000-00",
      ),
    );
    await page
      .getByText("Synthetic Witness ***.***.***-**", { exact: true })
      .first()
      .waitFor();
    await page.getByLabel(/I reviewed this document/).check();
    const both = await download("Sign and download");
    assert.deepEqual(both.subarray(0, output.length), output);
    const { verifyHistory } = await import("./signature-verification.js");
    const final = await readSignatureForm(both);
    await verifyHistory(both, final, readSignatureForm);
    assert.deepEqual(
      final.fields.map((f) => f.holder),
      ["Nubo Synthetic Signer", "Synthetic Witness ***.***.***-**"],
    );
    if (!browserOnly) verifyIndependent(both, true);
    if (process.argv.includes("--cosign"))
      execFileSync("python3", ["scripts/check-cosign.py", dir, "nubo"], {
        stdio: "inherit",
      });
    await page.waitForFunction(
      () => document.activeElement?.textContent === "Signed copy exported",
    );
    await click("Close tools");
    await open("Both.pdf", both);
    await click("Signature summary");
    await page.getByText(/All fields signed/).waitFor();
    assert.equal(await page.locator(".signature-summary li").count(), 2);
    assert.equal(await page.locator("dialog input").count(), 0);
    assert.ok(
      !(await page.locator("dialog[open]").innerText()).includes(
        "000.000.000-00",
      ),
    );
    await page.keyboard.press("Escape");
    assert.equal(await button("Sign with certificate").count(), 0);
    assert.deepEqual(await download("Save copy"), both);
    const white = await PDFDocument.create();
    white.addPage().drawText("Fictional white text", { color: rgb(1, 1, 1) });
    await open("White.pdf", Buffer.from(await white.save()));
    await click("Tools");
    await page.getByText("Digital signatures", { exact: true }).click();
    await page.getByText(/White or invisible text detected/).waitFor();
    await click("Close tools");
    assert.deepEqual(errors, []);
    console.log(
      engine.name(),
      browser.version(),
      "offline request, certificate review, consent, two Nubo signatures and unchanged reopen passed",
    );
  } finally {
    await browser.close();
  }
}
let server;
try {
  const pfx = fixture();
  if (!browserOnly) await documentTests(pfx);
  server = await preview({
    preview: { host: "127.0.0.1", port: 5366, strictPort: true },
  });
  await flow({ chromium, firefox, webkit }[process.argv[2] || "chromium"], pfx);
} finally {
  await server?.close();
  rmSync(dir, { recursive: true, force: true });
}
