"""Verify standard markup with independent PDF readers and an external edit."""

from pathlib import Path
from shutil import which
from subprocess import run
from tempfile import TemporaryDirectory

import fitz
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parents[1]


def nubo(folder, code):
    run(["node", "--input-type=module", "-e", """
import {readFileSync,writeFileSync} from 'node:fs';
import {PDFDocument,degrees} from 'pdf-lib';
import {annotate,listAnnotations} from './annotations.js';
import assert from 'node:assert/strict';
const path = name => process.argv[1] + '/' + name + '.pdf';
""" + code, str(folder)], cwd=ROOT, check=True)


def create(folder):
    nubo(folder, """
const pdf = await PDFDocument.create();
for (const rotation of [0,90,180,270]) {
  const page = pdf.addPage([380,460]);
  page.setCropBox(10,15,330,425);
  page.setRotation(degrees(rotation));
  page.drawText('Sample document',{x:45,y:320,size:20});
}
let bytes = await pdf.save();
writeFileSync(path('base'),bytes);
for(let index=0;index<4;index++)
  bytes=await annotate(bytes,{kind:'note',text:'Revisão '+index,point:{index,x:329,y:25}});
bytes=await annotate(bytes,{kind:'highlight',marks:[
  {index:0,x:45,y:318,width:65,height:20},{index:0,x:116,y:318,width:88,height:20}
]});
const highlight=(await listAnnotations(bytes)).find(item=>item.kind==='Highlight');
bytes=await annotate(bytes,{kind:'edit',id:highlight.id,text:'Check wording'});
writeFileSync(path('marked'),bytes);
""")


def check(folder):
    source = folder / "marked.pdf"
    original = PdfReader(folder / "base.pdf")
    reader = PdfReader(source)
    for index, page in enumerate(reader.pages):
        assert page.get_contents().get_data() == original.pages[index].get_contents().get_data()
        note = page["/Annots"][0].get_object()
        assert note["/Subtype"] == "/FreeText"
        assert note["/Contents"] == f"Revisão {index}"
        assert note["/AP"]["/N"]["/Subtype"] == "/Form"
        assert note["/F"] == 4
    highlight = reader.pages[0]["/Annots"][1].get_object()
    assert highlight["/Subtype"] == "/Highlight"
    assert len(highlight["/QuadPoints"]) == 16
    assert highlight["/Contents"] == "Check wording"

    with fitz.open(source) as doc:
        for page in doc:
            note = next(page.annots())
            assert note.type[1] == "FreeText"
            assert page.rect.contains(note.rect * page.rotation_matrix)
            # Just the annotation's pixels must contain visible ink.
            pix = note.get_pixmap(colorspace=fitz.csGRAY)
            assert min(pix.samples) < 130 and max(pix.samples) > 220
            assert page.get_pixmap().samples != page.get_pixmap(annots=False).samples
            if page.number == 0:
                note.set_info(content="Reviewed externally")
                note.update()
        doc.save(folder / "external.pdf")

    nubo(folder, """
const input=readFileSync(path("external"));
const items=await listAnnotations(input);
assert.equal(items[0].text,"Reviewed externally");
const updated=await annotate(input,{kind:"edit",id:items[0].id,text:"Returned to Nubo"});
const result=await annotate(updated,{kind:"remove",id:items[1].id});
writeFileSync(path("final"),result);
""")
    final = folder / "final.pdf"
    with fitz.open(final) as doc:
        page = doc[0]
        assert [a.info["content"] for a in page.annots()] == ["Returned to Nubo"]
        assert "Sample document" in page.get_text()
    if which("qpdf"):
        for file in (source, final):
            run(["qpdf", "--check", file], check=True, capture_output=True)
    print("FreeText and Highlight passed in pypdf and MuPDF, including an external edit")


def check_print_sample(folder):
    sample = folder / "print.pdf"
    run(["node", "scripts/make-annotation-sample.mjs", str(sample)], cwd=ROOT, check=True)
    if which("qpdf"):
        run(["qpdf", "--check", sample], check=True, capture_output=True)
    reader = PdfReader(sample)
    assert len(reader.pages) == 1
    marks = [ref.get_object() for ref in reader.pages[0]["/Annots"]]
    assert [a["/Subtype"] for a in marks] == ["/Highlight", "/FreeText"]
    assert [a["/Contents"] for a in marks] == ["Confirm the opening day.", "Meet at the café at 9 am."]
    assert all(a["/F"] == 4 and a["/AP"]["/N"]["/Subtype"] == "/Form" for a in marks)
    with fitz.open(sample) as doc:
        page = doc[0]
        highlight, note = page.annots()
        assert not highlight.rect.intersects(note.rect)
        for mark in [highlight, note]:
            assert page.rect.contains(mark.rect)
            on = page.get_pixmap(clip=mark.rect)
            off = page.get_pixmap(clip=mark.rect, annots=False)
            assert on.samples != off.samples
    print("Both sample annotations have print flags and visible appearances")


with TemporaryDirectory() as directory:
    create(Path(directory))
    check(Path(directory))
    check_print_sample(Path(directory))
