"""Exercise the built editor in desktop Safari using Apple's WebDriver."""

from base64 import b64decode, b64encode
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory
from threading import Thread

from pypdf import PdfReader

from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.safari.service import Service
from selenium.webdriver.support import expected_conditions as conditions
from selenium.webdriver.support.ui import WebDriverWait

DIST = Path(__file__).resolve().parents[1] / "dist"


def check(driver, url):
    wait = WebDriverWait(driver, 45)
    print("Testing", driver.capabilities["browserName"], driver.capabilities["browserVersion"])
    driver.get(url)

    def visible(selector):
        return wait.until(conditions.visibility_of_element_located((By.CSS_SELECTOR, selector)))

    visible('main[aria-label="Page 1 of 3"] .page[data-page-number="1"] canvas')
    visible('button[aria-label="Next page"]').click()
    visible('main[aria-label="Page 2 of 3"] .page[data-page-number="2"] canvas')
    origin = visible('button[aria-label="Annotations"]')
    origin.click()
    visible('dialog[open] button[aria-label="Close annotations"]').click()
    wait.until(conditions.invisibility_of_element_located((By.CSS_SELECTOR, "dialog[open]")))
    wait.until(lambda browser: browser.switch_to.active_element == origin)
    print("Safari displayed the guide, changed pages and restored keyboard focus")


def import_sample(driver, wait, data, filename):
    # WebDriver cannot operate the native picker. Deliver the same File
    # and change event to the production input without writing to a server.
    driver.execute_script("""
        const bytes = Uint8Array.from(atob(arguments[0]), c => c.charCodeAt(0));
        const files = new DataTransfer();
        files.items.add(new File([bytes], arguments[1], {type: 'application/pdf'}));
        const picker = document.querySelector('header input[type=file]');
        picker.files = files.files;
        picker.dispatchEvent(new Event('change', {bubbles:true}));
    """, b64encode(data).decode("ascii"), filename)
    wait.until(conditions.text_to_be_present_in_element((By.CSS_SELECTOR, ".filename"), filename))
    wait.until(conditions.visibility_of_element_located(
        (By.CSS_SELECTOR, 'main[aria-label="Page 1 of 1"] canvas')))


def capture_export(driver, button=None, expected="Sample-edited.pdf"):
    # Capture the exact blob at the download boundary. Keep the OS save
    # dialog out of automation. Neither hook is included in the web build.
    driver.execute_script("""
        window.sampleExport = null;
        const create = URL.createObjectURL;
        const click = HTMLAnchorElement.prototype.click;
        const blobs = new Map();
        URL.createObjectURL = function(blob) {
            const url = create.call(URL, blob);
            blobs.set(url, blob);
            return url;
        };
        HTMLAnchorElement.prototype.click = function() {
            if (!this.download) return click.call(this);
            URL.createObjectURL = create;
            HTMLAnchorElement.prototype.click = click;
            const file = blobs.get(this.href);
            const reader = new FileReader();
            reader.onload = () => {
                window.sampleExport = [this.download, file.type, reader.result.split(',')[1]];
            };
            reader.readAsDataURL(file);
        };
    """)
    (button or driver.find_element(By.CSS_SELECTOR, "header button.export")).click()
    filename, kind, encoded = WebDriverWait(driver, 20).until(
        lambda browser: browser.execute_script("return window.sampleExport || null"))
    assert filename == expected and kind == "application/pdf"
    return b64decode(encoded, validate=True)


def check_round_trip(driver, folder):
    sample = folder / "Sample.pdf"
    run(["node", "scripts/make-annotation-sample.mjs", str(sample)], check=True, cwd=DIST.parent)
    wait = WebDriverWait(driver, 45)
    import_sample(driver, wait, sample.read_bytes(), sample.name)
    driver.find_element(By.CSS_SELECTOR, 'button[aria-label="Annotations"]').click()
    edit = (By.CSS_SELECTOR, 'button[aria-label="Edit note 2 on page 1"]')
    wait.until(conditions.element_to_be_clickable(edit)).click()
    field = wait.until(conditions.visibility_of_element_located(
        (By.CSS_SELECTOR, 'dialog.annotations form label input')))
    assert field.get_attribute("value") == "Meet at the café at 9 am."
    field.clear()
    field.send_keys("Reviewed in Safari at 10 am.")
    assert field.get_attribute("value") == "Reviewed in Safari at 10 am."
    driver.find_element(By.CSS_SELECTOR, 'dialog.annotations button[type="submit"]').click()
    wait.until(conditions.invisibility_of_element_located((By.CSS_SELECTOR, "dialog[open]")))
    output = capture_export(driver)
    exported = folder / "Export.pdf"
    exported.write_bytes(output)
    doc = PdfReader(exported, strict=True)
    assert len(doc.pages) == 1
    marks = [ref.get_object() for ref in doc.pages[0]["/Annots"]]
    assert [m["/Subtype"] for m in marks] == ["/Highlight", "/FreeText"]
    assert [m["/Contents"] for m in marks] == ["Confirm the opening day.", "Reviewed in Safari at 10 am."]
    assert all(m["/F"] & 4 and "/AP" in m for m in marks)
    import_sample(driver, wait, output, "Export.pdf")
    driver.find_element(By.CSS_SELECTOR, 'button[aria-label="Annotations"]').click()
    wait.until(conditions.text_to_be_present_in_element(
        (By.CSS_SELECTOR, 'dialog.annotations ul'), "Reviewed in Safari at 10 am."))
    wait.until(conditions.element_to_be_clickable(edit))
    print("Safari imported, edited, exported and reopened the sample. pypdf verified both annotations.")
    return exported


def check_signatures(driver, folder):
    """Sign both fields with disposable local keys through the production UI."""
    from io import BytesIO
    from secrets import token_urlsafe
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.serialization import pkcs12
    from pyhanko.keys import load_cert_from_pemder
    from pyhanko.pdf_utils.reader import PdfFileReader
    from pyhanko.sign.validation import validate_pdf_signature
    from pyhanko_certvalidator import ValidationContext
    from test_certificate_chain import issue

    request = folder / "Request.pdf"
    run(["node", "scripts/make-signature-sample.mjs", str(request)], check=True, cwd=DIST.parent)
    driver.get(driver.current_url)
    wait = WebDriverWait(driver, 60)
    wait.until(conditions.visibility_of_element_located(
        (By.CSS_SELECTOR, 'main[aria-label="Page 1 of 3"] canvas')))
    data = request.read_bytes()
    roots = []
    for index in range(2):
        import_sample(driver, wait, data, f"Round{index}.pdf")
        button = (By.XPATH, '//button[normalize-space(.)="Sign with certificate"]')
        wait.until(conditions.element_to_be_clickable(button)).click()
        cert, key = issue(f"Synthetic Safari Tester {index}", False)
        path = folder / f"tester{index}.crt"
        path.write_bytes(cert.public_bytes(serialization.Encoding.PEM))
        roots.append(load_cert_from_pemder(str(path)))
        password = token_urlsafe(24)
        pfx = pkcs12.serialize_key_and_certificates(
            b"demo", key, cert, [], serialization.BestAvailableEncryption(password.encode()))
        driver.execute_script("""
            const pfx = Uint8Array.from(atob(arguments[0]), c => c.charCodeAt(0));
            const files = new DataTransfer();
            files.items.add(new File([pfx], 'test.p12', {type: 'application/x-pkcs12'}));
            const input = document.querySelector('dialog[open] form input[type=file]');
            input.files = files.files;
            input.dispatchEvent(new Event('change', {bubbles:true}));
        """, b64encode(pfx).decode("ascii"))
        driver.find_element(By.CSS_SELECTOR, 'dialog[open] input[type=password]').send_keys(password)
        wait.until(conditions.element_to_be_clickable(
            (By.CSS_SELECTOR, 'dialog[open] button[type=submit]'))).click()
        consent = (By.XPATH, '//dialog//label[contains(.,"I reviewed this document")]//input')
        wait.until(conditions.element_to_be_clickable(consent)).click()
        export = (By.XPATH, '//button[normalize-space(.)="Sign and download"]')
        signed = capture_export(driver, wait.until(conditions.element_to_be_clickable(export)),
                                f"Round{index}-signed.pdf")
        assert signed.startswith(data)
        data = signed
        driver.find_element(By.CSS_SELECTOR, 'button[aria-label="Close tools"]').click()
    context = ValidationContext(trust_roots=roots, allow_fetching=False)
    signatures = PdfFileReader(BytesIO(data)).embedded_signatures
    assert len(signatures) == 2
    for signature in signatures:
        result = validate_pdf_signature(signature, context)
        assert result.bottom_line, result.summary()
    print("Desktop Safari signed two revisions. pyHanko accepted both using only synthetic test roots.")


if __name__ == "__main__":
    if not (DIST / "editor.html").is_file():
        raise SystemExit("Build the editor with npm run build first.")
    handler = partial(SimpleHTTPRequestHandler, directory=str(DIST))
    with TemporaryDirectory() as tmp, ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with webdriver.Safari(service=Service("/usr/bin/safaridriver")) as safari:
                check(safari, f"http://127.0.0.1:{server.server_port}/editor.html")
                check_signatures(safari, Path(tmp))
                exported = check_round_trip(safari, Path(tmp))
            run(["xcrun", "swift", str(DIST.parent / "scripts/check-pdfkit.swift"),
                 str(exported), str(Path(tmp) / "Apple.pdf")], check=True)
        finally:
            server.shutdown()
