"""Verify dense references and inline image rendering with libqpdf 12 and MuPDF."""

from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory

import fitz
import pikepdf

ROOT = Path(__file__).resolve().parents[1]


def check(folder):
    run(["node", "--input-type=module", "-e", """
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { selectionFixture, indirectLengthFixture } from "./test-selection-compat.mjs";
import { deletePage } from "./page-selection.js";
import { organize } from "./document-edits.js";
const {data} = await indirectLengthFixture();
writeFileSync(join(process.argv[1],"indirect.pdf"),(await organize(data,1,"move","2")).bytes);
for (const kind of ["raw", "flate"]) {
  const source = await selectionFixture(kind, true);
  const save = (action, data) => writeFileSync(join(process.argv[1], kind + "-" + action + ".pdf"), data);
  save("input", source);
  save("delete", await deletePage(source, 1));
  save("extract", (await organize(source, 1, "extract", "1")).bytes);
}
""", str(folder)], cwd=ROOT, check=True)
    with pikepdf.open(folder / "indirect.pdf", attempt_recovery=False) as moved:
        assert not moved.check_pdf_syntax() and not moved.get_warnings()
        assert moved.pages[1].Contents.read_raw_bytes().endswith(b"\r")
        print("Indirect stream length preserved the final checksum byte")
    for kind in ["raw", "flate"]:
        path = folder / f"{kind}-input.pdf"
        with pikepdf.open(path, attempt_recovery=False) as original:
            assert original.trailer.Size > 4400 and len(original.pages) == 2
        with fitz.open(path) as doc:
            expected = doc[0].get_pixmap().samples
            assert len(doc[0].get_image_info()) == 1
        for action in ["extract", "delete"]:
            path = folder / f"{kind}-{action}.pdf"
            with pikepdf.open(path, attempt_recovery=False) as pdf:
                assert not pdf.check_pdf_syntax() and not pdf.get_warnings()
                assert len(pdf.pages) == 1 and pdf.trailer.Size < 20
                assert list(pdf.pages[0].Resources.ExtGState.keys()) == ["/Keep"]
                assert pdf.pages[0].Contents.read_bytes().endswith(b"re f\n")
            with fitz.open(path) as doc:
                assert not doc.is_repaired
                assert len(doc[0].get_image_info()) == 1
                assert doc[0].get_pixmap().samples == expected
            print(kind, action, "matched pixels and opened without recovery")


if __name__ == "__main__":
    print("pikepdf", pikepdf.__version__, "libqpdf", pikepdf.__libqpdf_version__)
    assert int(pikepdf.__libqpdf_version__.split(".")[0]) >= 12
    with TemporaryDirectory() as tmp:
        check(Path(tmp))
