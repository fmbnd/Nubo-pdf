"""Generate real Writer/Cairo PDFs and compare rendered pages and stored images."""

import os
import re
from io import BytesIO
from pathlib import Path
from shutil import which
from subprocess import run
from tempfile import TemporaryDirectory

import fitz
from docx import Document
from docx.shared import Inches
from PIL import Image, ImageDraw
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parents[1]


def generate(folder):
    doc = Document()
    for n, color in enumerate(["red", "green", "blue"], 1):
        if n > 1:
            doc.add_page_break()
        doc.add_heading(f"Sample section {n}", 1)
        doc.add_paragraph(f"Review example {n}")
        picture = BytesIO()
        Image.new("RGB", (80, 40), color).save(picture, "PNG")
        doc.add_picture(picture, width=Inches(2))
    doc.save(folder / "writer.docx")
    run([os.environ.get("SOFFICE", "soffice"), "--headless",
         "-env:UserInstallation=" + (folder / "profile").as_uri(),
         "--convert-to", "pdf", "--outdir", str(folder), "writer.docx"],
        check=True, cwd=folder, timeout=90)
    run(["pdftocairo", "-pdf", "writer.pdf", "cairo.pdf"], check=True, cwd=folder)
    # An image-only JPEG PDF approximates a scanner. It exercises image
    # streams that the content parser should never try to decompress.
    scans = []
    for n in range(3):
        scan = Image.new("L", (1275, 1650), "white")
        ink = ImageDraw.Draw(scan)
        ink.rectangle((150, 120, 400 + 100 * n, 175), fill="black")
        for y in range(300, 1450, 52):
            ink.line((150, y, 1040 - (y % 7) * 20, y), width=5, fill=80)
        scans.append(scan)
    scans[0].save(folder / "scan.pdf", save_all=True, append_images=scans[1:],
                  resolution=150, title="Synthetic grayscale scan")
    run(["node", "--input-type=module", "-e", """
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { resourceFixture } from './test-shared-resources.mjs';
import { inheritedPages } from './test-page-graphics.mjs';
import { deletePage } from './page-selection.js';
import { organize } from './document-edits.js';
const file = name => join(process.argv[1], name + '.pdf');
const shared = await resourceFixture();
writeFileSync(file('shared'), shared);
writeFileSync(file('shared-delete'), await deletePage(shared, 1));
writeFileSync(file('shared-extract'), (await organize(shared,1,'extract','1')).bytes);
writeFileSync(file('inherited'), await inheritedPages());
for (const name of ['writer', 'cairo', 'inherited', 'scan']) {
  const bytes = readFileSync(file(name));
  writeFileSync(file(name+'-delete'), await deletePage(bytes, 1));
  writeFileSync(file(name+'-extract'), (await organize(bytes,1,'extract','1')).bytes);
  writeFileSync(file(name+'-move'), (await organize(bytes,1,'move','3')).bytes);
}
""", str(folder)], cwd=ROOT, check=True)


def stored_ids(reader):
    # Include unreachable objects but skip unused slots in sparse xref tables.
    ids = set(reader.xref_objStm)
    for table in reader.xref.values():
        ids.update(i for i, offset in table.items() if offset and i)
    return ids


def images(path, doc):
    return sorted(doc.xref_stream(i) for i in stored_ids(PdfReader(path))
                  if doc.xref_get_key(i, "Subtype") == ("name", "/Image"))


def check(folder, name):
    source = folder / f"{name}.pdf"
    with fitz.open(source) as original:
        assert len(original) == 3
        print(name, original.metadata["producer"])
        if name in {"writer", "cairo"}:
            assert re.search(rb"/Length\s+\d+\s+0\s+R", source.read_bytes())
        if name != "inherited":
            assert len(set(images(source, original))) == 3
        if name == "writer":
            print("Writer image resources per page", [len(p.get_images()) for p in original])
        assert bool(original[0].get_text().strip()) == (name != "scan")
        for action, order in [("delete", [0, 2]), ("extract", [0]), ("move", [1, 2, 0])]:
            output = folder / f"{name}-{action}.pdf"
            if which("qpdf"):
                run(["qpdf", "--check", output], capture_output=True, check=True)
            with fitz.open(output) as result:
                assert not result.is_repaired and len(result) == len(order)
                expected = []
                for page, index in zip(result, order):
                    before = original[index]
                    assert before.rect == page.rect and before.rotation == page.rotation
                    assert before.get_text() == page.get_text()
                    assert before.get_pixmap().samples == page.get_pixmap().samples
                    for info in before.get_image_info(xrefs=True):
                        assert info["xref"]
                        expected.append(original.xref_stream(info["xref"]))
                assert images(output, result) == sorted(expected)
                print(action, "matched pixels and text,", len(expected), "stored images")


def check_shared(folder):
    with fitz.open(folder / "shared.pdf") as original:
        expected = original[0].get_pixmap().samples
        assert expected != original[1].get_pixmap().samples
        for action in ["extract", "delete"]:
            output = folder / f"shared-{action}.pdf"
            if which("qpdf"):
                run(["qpdf", "--check", output], capture_output=True, check=True)
            reader = PdfReader(output)
            with fitz.open(output) as result:
                assert len(result) == 1 and not result.is_repaired
                assert result[0].get_pixmap().samples == expected
                for i in stored_ids(reader):
                    assert "ONLY-Drop" not in result.xref_object(i)
                    assert b"ONLY-Drop" not in (result.xref_stream(i) or b"")
            resources = reader.pages[0]["/Resources"]
            for name in ["/Pattern", "/Properties", "/Shading", "/ExtGState"]:
                assert list(resources[name]) == ["/Keep"]
            assert list(resources["/Pattern"]["/Keep"]["/Resources"]["/Properties"]) == ["/Keep"]
            print(action, "matched pattern pixels and removed unused resource markers")


with TemporaryDirectory() as tmp:
    dest = Path(tmp)
    generate(dest)
    check_shared(dest)
    for fixture in ["writer", "cairo", "inherited", "scan"]:
        check(dest, fixture)
