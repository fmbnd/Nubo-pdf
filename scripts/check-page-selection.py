"""Independently check a synthetic PDF with links, outlines and a form."""

from pathlib import Path
from shutil import which
from subprocess import check_output, run
from tempfile import TemporaryDirectory

import fitz
from pypdf import PdfReader
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas

ROOT = Path(__file__).resolve().parents[1]
MARKER = "OMITTED-SAMPLE-95893"


def create(path, with_field):
    doc = canvas.Canvas(str(path), pagesize=letter, pageCompression=1)
    doc.bookmarkPage("first")
    doc.addOutlineEntry("Overview", "first")
    doc.drawString(72, 700, "Overview page")
    doc.linkRect("Omitted destination", "middle", (72, 640, 170, 666))
    doc.linkRect("Retained destination", "last", (72, 590, 170, 612))
    if with_field:
        doc.acroForm.textfield(name="Review", value="Example A", x=72, y=500,
                               width=200, height=24)
    doc.showPage()
    doc.bookmarkPage("middle")
    doc.addOutlineEntry(MARKER, "middle")
    doc.drawString(72, 700, MARKER)
    doc.showPage()
    doc.bookmarkPage("last")
    doc.addOutlineEntry("End", "last")
    doc.drawString(72, 700, "Final example text")
    doc.showPage()
    doc.save()
    source = PdfReader(path)
    assert MARKER in source.pages[1].extract_text()
    assert len(source.pages[0]["/Annots"]) == (3 if with_field else 2)


def check(path, operation):
    if which("qpdf"):
        check_output(["qpdf", "--check", str(path)])
    result = PdfReader(path)
    assert len(result.pages) == 2
    assert [p.extract_text().strip() for p in result.pages] == [
        "Overview page", "Final example text"]
    links = [a.get_object() for a in result.pages[0]["/Annots"]
             if a.get_object()["/Subtype"] == "/Link"]
    assert len(links) == 1
    assert links[0]["/Dest"][0].idnum == result.pages[1].indirect_reference.idnum
    if operation == "delete":
        assert result.get_fields()["Review"]["/V"] == "Example A"
        assert [(d.title, result.get_destination_page_number(d))
                for d in result.outline] == [("Overview", 0), ("End", 1)]
    else:
        assert not result.outline

    assert MARKER.encode() not in path.read_bytes()
    with fitz.open(path) as pdf:
        assert not pdf.is_repaired
        ids = set(result.xref_objStm)
        for table in result.xref.values():
            ids.update(i for i, offset in table.items() if offset and i)
        pages = 0
        for i in sorted(ids):
            assert MARKER not in pdf.xref_object(i)
            pages += pdf.xref_get_key(i, "Type") == ("name", "/Page")
            if pdf.xref_is_stream(i):
                assert MARKER.encode() not in pdf.xref_stream(i)
        assert pages == 2
    text = check_output(["pdftotext", str(path), "-"])
    assert MARKER.encode() not in text and b"Overview" in text and b"Final" in text
    print(operation, "passed with", len(ids), "objects checked and two page leaves")


with TemporaryDirectory() as tmp:
    for operation in ("delete", "extract"):
        source = Path(tmp, "input.pdf")
        output = Path(tmp, "output.pdf")
        create(source, with_field=operation == "delete")
        run(["node", "--input-type=module", "-e", """
import {readFileSync,writeFileSync} from 'node:fs';
import {deletePage} from './page-selection.js';
import {organize} from './document-edits.js';
const input = readFileSync(process.argv[1]);
const result = process.argv[3] === 'delete'
  ? await deletePage(input,1)
  : (await organize(input,1,'extract','1,3')).bytes;
writeFileSync(process.argv[2],result);
""", str(source), str(output), operation], check=True, cwd=ROOT)
        check(output, operation)
