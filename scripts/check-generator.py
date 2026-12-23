"""Compare page edits on local, non-confidential PDFs with qpdf and MuPDF."""

from argparse import ArgumentParser
from pathlib import Path
from subprocess import PIPE, run
from tempfile import TemporaryDirectory

import fitz

ROOT = Path(__file__).resolve().parents[1]


def lines(text):
    # Tag removal can change ActualText for a discretionary hyphen or
    # trailing spaces. Keep these changes visible in the report.
    return [line.rstrip(" ").replace("\u00ad", "-") for line in text.split("\n")]


def check(source, allow_tag_changes):
    with TemporaryDirectory() as temp, fitz.open(source) as original:
        print(source.name, len(original), "pages", flush=True)
        if original.needs_pass or original.is_repaired or not len(original):
            raise ValueError("Choose a readable, unprotected source without repairs.")
        # Use separate copies of the original for each edit. A refusal is
        # recorded as a failed check, never as a successful comparison.
        run(["node", "--input-type=module", "-e", """
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deletePage } from './page-selection.js';
import { organize } from './document-edits.js';
const bytes = readFileSync(process.argv[1]);
const save = (name, data) => writeFileSync(join(process.argv[2], name + '.pdf'), data);
save('extract', (await organize(bytes, 1, 'extract', '1')).bytes);
if (Number(process.argv[3]) > 1) {
  save('delete', await deletePage(bytes, 1));
  save('move', (await organize(bytes, 1, 'move', '2')).bytes);
}
""", str(source.resolve()), temp, str(len(original))], cwd=ROOT, check=True)
        edits = {"extract": [0]}
        if len(original) > 1:
            rest = list(range(2, len(original)))
            edits.update(delete=[0, *rest], move=[1, 0, *rest])
        for action, order in edits.items():
            output = Path(temp) / f"{action}.pdf"
            run(["qpdf", "--check", output], stdout=PIPE, check=True)
            with fitz.open(output) as result:
                assert not result.is_repaired and len(result) == len(order)
                for page, index in zip(result, order):
                    before = original[index]
                    where = f"{source.name}, {action}, original page {index + 1}"
                    assert before.rect == page.rect and before.rotation == page.rotation, where
                    old, new = before.get_text(), page.get_text()
                    if old != new:
                        print("Text extraction changed on", where, flush=True)
                        assert allow_tag_changes and action != "move", where
                        assert original.xref_get_key(original.pdf_catalog(), "StructTreeRoot")[0] != "null", where
                        assert lines(old) == lines(new), where
                        assert before.get_texttrace() == page.get_texttrace(), where
                    assert before.get_pixmap().samples == page.get_pixmap().samples, where
            print(action, len(order), "pages matched pixels and geometry", flush=True)


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("files", type=Path, nargs="+")
    parser.add_argument("--allow-tag-changes", action="store_true",
                        help="Report trailing spaces and soft hyphens after tag loss, requiring identical glyphs.")
    args = parser.parse_args()
    for path in args.files:
        check(path, args.allow_tag_changes)
