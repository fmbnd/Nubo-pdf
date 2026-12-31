"""Co-sign a synthetic fixture from test-signatures.mjs with a second test identity."""

import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from pyhanko.keys import load_cert_from_pemder
from pyhanko.pdf_utils.incremental_writer import IncrementalPdfFileWriter
from pyhanko.pdf_utils.reader import PdfFileReader
from pyhanko.sign import signers
from pyhanko.sign.fields import SigSeedSubFilter
from pyhanko.sign.validation import validate_pdf_signature
from pyhanko_certvalidator import ValidationContext


def check_nubo(directory):
    context = ValidationContext(
        trust_roots=[load_cert_from_pemder(str(directory / name)) for name in ("test.crt", "witness.crt")],
        allow_fetching=False,
    )
    with (directory / "result.pdf").open("rb") as stream:
        signatures = PdfFileReader(stream).embedded_signatures
        assert len(signatures) == 2
        for index, signature in enumerate(signatures):
            result = validate_pdf_signature(signature, context)
            assert result.intact and result.valid and result.bottom_line, result.summary()
            assert result.modification_level.name == ("FORM_FILLING" if index == 0 else "NONE")
        print("pyHanko accepted both Nubo signatures using fixture-only trust")


def check(directory):
    source = directory / "result.pdf"
    with TemporaryDirectory() as work:
        subprocess.run(
            ["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
             "-subj", "/CN=Nubo Synthetic Witness", "-addext", "basicConstraints=critical,CA:FALSE",
             "-addext", "keyUsage=critical,digitalSignature,nonRepudiation",
             "-keyout", "second.key", "-out", "second.crt"],
            cwd=work, check=True, capture_output=True,
        )
        cert = str(Path(work) / "second.crt")
        signer = signers.SimpleSigner.load(str(Path(work) / "second.key"), cert)
        # Trust only the two disposable test certificates for this one run.
        context = ValidationContext(
            trust_roots=[load_cert_from_pemder(str(directory / "test.crt")), load_cert_from_pemder(cert)],
            allow_fetching=False,
        )
        with source.open("rb") as stream:
            signed = signers.sign_pdf(
                IncrementalPdfFileWriter(stream),
                signers.PdfSignatureMetadata(field_name="NuboSign_2", subfilter=SigSeedSubFilter.PADES),
                signer=signer, existing_fields_only=True,
            )
        assert signed.getvalue().startswith(source.read_bytes())
        signatures = PdfFileReader(signed).embedded_signatures
        assert len(signatures) == 2
        for index, signature in enumerate(signatures):
            result = validate_pdf_signature(signature, context)
            assert result.intact and result.valid and result.bottom_line, result.summary()
            assert result.modification_level.name == ("FORM_FILLING" if index == 0 else "NONE")
        print("pyHanko accepted a second incremental signature with fixture-only trust")


if __name__ == "__main__":
    (check_nubo if "nubo" in sys.argv[2:] else check)(Path(sys.argv[1]))
