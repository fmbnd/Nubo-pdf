import {createServer} from 'vite'
import {PDFDocument} from 'pdf-lib'
import assert from 'node:assert/strict'
const server=await createServer({server:{port:5278,strictPort:true}})
await server.listen()
import { chromium } from "@playwright/test";
const b = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage();
  p.setDefaultTimeout(6000);
  p.on("pageerror", console.error);
  p.on("dialog", (d) => {
    console.log(d.message());
    d.accept();
  });
  await p.goto("http://localhost:5278");
  await p.waitForSelector("main canvas");
  assert.equal(await p.title(), "Nubo PDF");
  await p.getByText("Nubo PDF", { exact: true }).waitFor();
  await p.getByText("Texto", { exact: true }).click();
  await p.getByLabel("Nota").fill("Revisão 01");
  await p.locator("main canvas").click({ position: { x: 59, y: 105 } });
  await p.getByText("Destacar").click();
  await p.locator("main canvas").click({ position: { x: 46, y: 644 } });
  await p.getByTitle("Desfazer").click();
  await p.getByTitle("Refazer").click();
  const dl = p.waitForEvent("download");
  await p.getByText("Exportar PDF").click();
const bytes=await import("node:fs/promises").then(async fs=>fs.readFile(await (await dl).path()))
const doc=await PDFDocument.load(bytes)
assert.equal(doc.getPageCount(),3)
} finally {await b.close();await server.close()}
