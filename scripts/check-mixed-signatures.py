"""Independent PAdES updates and checks on disposable files for test-signatures.mjs."""

from pathlib import Path
import sys

from pyhanko.keys import load_cert_from_pemder
from pyhanko.pdf_utils.incremental_writer import IncrementalPdfFileWriter
from pyhanko.pdf_utils.reader import PdfFileReader
from pyhanko.pdf_utils import generic
from pyhanko.sign import signers
from pyhanko.sign.fields import SigSeedSubFilter
from pyhanko.sign.validation import validate_pdf_signature
from pyhanko_certvalidator import ValidationContext

folder = Path(sys.argv[1])
action = sys.argv[2]
if action == "verify":
    roots = [load_cert_from_pemder(str(folder / f"{n}.crt")) for n in ("test", "partner", "third")]
    context = ValidationContext(trust_roots=roots, allow_fetching=False)
    with (folder / "mixed.pdf").open("rb") as stream:
        signatures = PdfFileReader(stream).embedded_signatures
        assert len(signatures) == int(sys.argv[3])
        for sig in signatures:
            result = validate_pdf_signature(sig, context)
            assert result.valid and result.intact and result.bottom_line, result.summary()
        print("pyHanko accepted every revision in", len(signatures), "mixed signatures")
else:
    signer = signers.SimpleSigner.load(str(folder / "partner.key"), str(folder / "partner.crt"))
    with (folder / "in.pdf").open("rb") as source, (folder / "out.pdf").open("wb") as out:
        writer = IncrementalPdfFileWriter(source)
        if action == "rotate":
            # A real edit to the first page is outside the permitted signing update.
            ref, _ = writer.find_page_for_modification(0)
            ref.get_object()[generic.pdf_name("/Rotate")] = generic.NumberObject(90)
            writer.mark_update(ref)
        signers.sign_pdf(
            writer, signers.PdfSignatureMetadata(
                field_name="NuboSign_2", subfilter=SigSeedSubFilter.PADES),
            signer=signer, existing_fields_only=True, output=out)
