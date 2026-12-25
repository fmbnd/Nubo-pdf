"""Exercise the built editor in desktop Safari using Apple's WebDriver."""

from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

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


if __name__ == "__main__":
    if not (DIST / "editor.html").is_file():
        raise SystemExit("Build the editor with npm run build first.")
    handler = partial(SimpleHTTPRequestHandler, directory=str(DIST))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with webdriver.Safari(service=Service("/usr/bin/safaridriver")) as safari:
                check(safari, f"http://127.0.0.1:{server.server_port}/editor.html")
        finally:
            server.shutdown()
