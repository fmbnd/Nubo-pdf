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
import { PDFDocument, PDFName, PDFNumber, degrees } from "pdf-lib";
import { makeRequest } from "./signature-fields.js";
import {
  loadEditable,
  loadRequest,
  documentAccess,
} from "./document-session.js";
import {
  inspectIdentity,
  signRequest,
  verifyOutput,
} from "./certificate-signing.js";

const dir = mkdtempSync(join(tmpdir(), "nubo-signatures-"));
const pass = randomUUID();
function fixture() {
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
      "/CN=Nubo Synthetic Signer",
      "-addext",
      "basicConstraints=critical,CA:FALSE",
      "-addext",
      "keyUsage=critical,digitalSignature,nonRepudiation",
      "-keyout",
      "test.key",
      "-out",
      "test.crt",
    ],
    options,
  );
  execFileSync(
    "openssl",
    [
      "pkcs12",
      "-export",
      "-in",
      "test.crt",
      "-inkey",
      "test.key",
      "-out",
      "test.p12",
      "-passout",
      "stdin",
    ],
    options,
  );
  return read(join(dir, "test.p12"));
}
function verifyIndependent(data) {
  write(join(dir, "result.pdf"), data);
  execFileSync("qpdf", ["--check", "result.pdf"], { cwd: dir });
  const result = execFileSync("pdfsig", ["-nocert", "result.pdf"], {
    cwd: dir,
    encoding: "utf8",
  });
  assert.match(result, /Signature Validation: Signature is Valid/);
  assert.match(result, /Total document signed/);
  assert.match(result, /ETSI\.CAdES\.detached/);
  assert.match(result, /not signed/i);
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
  const identity = await inspectIdentity(Uint8Array.from(pfx), pass);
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
  await assert.rejects(signRequest(result, "NuboSign_1", identity));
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
    const cert = async (password) => {
      await page
        .getByLabel("Certificate file")
        .setInputFiles({
          name: "test.p12",
          buffer: pfx,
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
    const output = await download("Sign and download");
    verifyIndependent(output);
    if (process.argv.includes("--cosign"))
      execFileSync("python3", ["scripts/check-cosign.py", dir], {
        stdio: "inherit",
      });
    await click("Close tools");
    await open("Signed.pdf", output);
    await page.getByText("Signature detected · Read only").waitFor();
    assert.equal(await button("Sign with certificate").count(), 0);
    assert.deepEqual(await download("Save copy"), output);
    assert.deepEqual(errors, []);
    console.log(
      engine.name(),
      browser.version(),
      "offline request, certificate review, consent, signature and unchanged reopen passed",
    );
  } finally {
    await browser.close();
  }
}
let server;
try {
  const pfx = fixture();
  await documentTests(pfx);
  server = await preview({
    preview: { host: "127.0.0.1", port: 5366, strictPort: true },
  });
  await flow({ chromium, firefox, webkit }[process.argv[2] || "chromium"], pfx);
} finally {
  await server?.close();
  rmSync(dir, { recursive: true, force: true });
}
