"""Generate disposable PKCS#12 fixtures and check the large-chain PDF offline."""

import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.hazmat.primitives.serialization import pkcs12


def issue(name, ca, issuer=None, issuer_key=None):
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    subject = x509.Name([x509.NameAttribute(x509.oid.NameOID.COMMON_NAME, name)])
    now = datetime.now(timezone.utc)
    cert = (x509.CertificateBuilder().subject_name(subject).issuer_name(issuer.subject if issuer else subject)
            .public_key(key.public_key()).serial_number(x509.random_serial_number())
            .not_valid_before(now - timedelta(hours=1)).not_valid_after(now + timedelta(days=1))
            .add_extension(x509.BasicConstraints(ca=ca, path_length=None), critical=True)
            .add_extension(x509.KeyUsage(not ca, not ca, False, False, False, ca, ca, None, None), critical=True)
            .add_extension(x509.SubjectKeyIdentifier.from_public_key(key.public_key()), critical=False)
            .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(
                (issuer_key or key).public_key()), critical=False))
    if ca:
        # Simulate bulky issuers without relying on third-party certificates.
        urls = [x509.UniformResourceIdentifier(f"https://example.invalid/fixture/issuer/{n}") for n in range(125)]
        cert = cert.add_extension(x509.SubjectAlternativeName(urls), critical=False)
    return cert.sign(issuer_key or key, hashes.SHA256()), key


def fixtures(directory):
    password = serialization.BestAvailableEncryption(sys.stdin.buffer.read())
    issuer, key = issue("Synthetic Root", True)
    (directory / "root.crt").write_bytes(issuer.public_bytes(serialization.Encoding.PEM))
    root=issuer
    chain = []
    for index in range(3):
        issuer, key = issue(f"Synthetic Issuer {index}", True, issuer, key)
        chain.insert(0, issuer)
    leaf, key = issue("Synthetic Holder", False, issuer, key)
    other, _ = issue("Synthetic Issuer 2", True)
    for name, certificates in [("long", chain), ("incomplete", []),
                               ("wrong-issuer", [other]), ("gap", [chain[0],chain[2]]),
                               ("with-root", [*chain, root])]:
        (directory / f"{name}.pfx").write_bytes(
            pkcs12.serialize_key_and_certificates(b"test", key, leaf, certificates, password))


def check(directory):
    from pyhanko.keys import load_cert_from_pemder
    from pyhanko.pdf_utils.reader import PdfFileReader
    from pyhanko.sign.validation import validate_pdf_signature
    from pyhanko_certvalidator import ValidationContext
    context = ValidationContext(trust_roots=[load_cert_from_pemder(str(directory / "root.crt"))],
                                allow_fetching=False)
    with (directory / "result.pdf").open("rb") as stream:
        signature, = PdfFileReader(stream).embedded_signatures
        result = validate_pdf_signature(signature, context)
        assert result.bottom_line and len(result.validation_path) == 5, result.summary()
        print("pyHanko verified the complete synthetic five-certificate path")


if __name__ == "__main__":
    (check if "check" in sys.argv[2:] else fixtures)(Path(sys.argv[1]))
