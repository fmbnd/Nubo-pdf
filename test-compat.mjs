import { testEditing } from "./test-editing.mjs";
import { firefox, webkit } from "@playwright/test";
import { preview } from "vite";
import { testSafety } from "./test-safety.mjs";
import { testPassword } from "./test-password.mjs";
import { testProtection } from "./test-protection.mjs";

const engines = { firefox, webkit };
const names = process.argv.slice(2);
const defaultPort = names.length === 1 && names[0] === "webkit" ? 5309 : 5308;
const port = Number(process.env.NUBO_TEST_PORT || defaultPort);
const server = await preview({ preview: { port, strictPort: true } });
try {
  for (const name of names.length ? names : Object.keys(engines)) {
    const engine = engines[name];
    if (!engine) throw Error("Choose firefox or webkit.");
    const browser = await engine.launch({
      executablePath: process.env.NUBO_TEST_BROWSER,
    });
    const url = "http://localhost:" + port + "/editor.html";
    try {
      console.log(engine.name(), browser.version());
      await testEditing(browser, url);
      await testSafety(browser, url);
      await testPassword(browser, url);
      await testProtection(browser, url);
      console.log(engine.name(), "compatibility checks passed");
    } finally {
      await browser.close();
    }
  }
} finally {
  await server.close();
}
