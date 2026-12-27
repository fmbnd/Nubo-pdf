# Signature requests and signing preview

**Experimental in 0.5.0-dev.0. Use fictional documents and disposable certificates only.** This branch does not issue certificates or establish legal validity. A certificate can sign a file successfully while being self-signed, untrusted or revoked. The editor cannot establish which person controls a key.

## Choose a workflow

| Goal | Steps | What the file contains |
| --- | --- | --- |
| Add handwriting, a typed name or a picture | Open **Tools → Sign**. Choose **Draw**, **Type** or **Image** (PNG or JPEG). Adjust the width, place the mark on the page and save a copy. | A visual mark in the page content. Anyone with the image can reproduce it. No identity check or certificate is attached. |
| Ask for one or more certificate signatures | Finish all edits first. Open **Tools → Digital signatures**. Navigate to a page. Tap the preview or use the two sliders. Enter a role or name and select **Add required field**. Repeat as needed. Select **Download request**. | A new, unsigned PDF with up to 12 printable AcroForm signature fields. The original stays open. Send the downloaded request to the first signer yourself. |
| Sign one field locally | Reopen an unsigned Nubo request and select **Sign with certificate**. You can also select this immediately after adding fields. Choose the field, select a disposable password-protected PKCS#12 file, enter its password and review the certificate. Confirm your intent and select **Sign and download**. | An incremental PDF signature covering the entire exported revision. The selected field keeps its neutral label. Check the signature panel in an independent reader to see who signed. |
| Collect another signature | Pass the latest signed PDF to the next signer. Use a compatible incremental signer to fill the next existing field. Check every signature and the change history after each step. | Each signer covers their own revision. Editing, printing to PDF, flattening or merging separately signed copies can discard signatures or invalidate prior approvals. |

The PDF Required flag requests completion in supporting viewers. It cannot force anyone to sign, restrict a field to a particular identity, or prevent saving an incomplete document. Nubo does not send invitations, verify email, track completion or enforce signing order. A field label reflects the preparer's intent. Always verify that the actual certificate holder is the intended person.

Use distinct short Latin labels. Leave blank space on the page for fields. Nubo checks collisions with annotations during creation but cannot tell whether a field hides important text. Review the exported request independently before distributing it. All existing PDF content, including nonvisible information, can be covered by the signature. A visual mark can be placed **before** preparing the request. It cannot fill a certificate field.

## What is checked

- [Request creation](../signature-fields.js) starts from an editable PDF. The Required bit is set on each signature field. The form requests append-only updates from the beginning so an incremental co-signer can preserve the earlier revision.
- [Document permissions](../document-session.js) keep ordinary edits disabled for signature indicators, including pending requests. Only a narrow layout of empty signature fields supports local signing. Layout recognition provides no assurance about the origin or safety of a PDF. Files with existing signatures, unsupported forms, or failed inspection stay read-only.
- [Certificate review](../DigitalSignatures.jsx) accepts a password-protected .p12 or .pfx file up to 4 MiB on HTTPS or localhost. It shows the subject and issuer common names and expiry. The device clock, signing key usage, end-user status and minimum RSA size are checked locally. A name is a claim in a certificate. No authority has been verified.
- A [disposable worker](../certificate.worker.js) uses [LibPDF 0.5.4 and PKI.js](../certificate-signing.js). The request uses the PAdES B-B signing option, SHA-256 and detached CMS. A document-local workaround restores the selected widget's page and rectangle before LibPDF serializes the incremental update. Review it on every library upgrade.
- Before download, the worker checks the original byte prefix, page count, field locations and values, full revision coverage and the detached signature against the selected leaf certificate. This is a consistency check of a new export. Nubo does not validate signatures on incoming files or establish PAdES conformance.
- The worker ends on completion, failure, cancellation or timeout. The certificate review expires after two minutes. Nubo does not save the key or password. JavaScript cannot guarantee erasure of every memory copy. A compromised build, extension or device can compromise the key. A signed PDF includes the public certificate and can disclose personal identifiers. An export from an unlocked container is unencrypted.

No network service receives a PDF, certificate or digest from this workflow. There is no chain retrieval, revocation lookup, trusted timestamp, long-term validation evidence, token interface or cloud signing integration. The time shown comes from the device. Offline checks cannot establish the current status of an issuer or certificate.

## Brazil and qualified signatures

Brazil is the first jurisdiction considered for this design. [Federal guidance](https://www.gov.br/governodigital/pt-br/identidade/assinatura-eletronica/saiba-mais-sobre-a-assinatura-eletronica) distinguishes simple, advanced and qualified electronic signatures. A qualified signature relies on an ICP-Brasil certificate under Law 14,063/2020 and Provisional Measure 2,200-2/2001. The applicable rules depend on the transaction, parties and recipient. A typed, drawn or imported mark alone cannot demonstrate the requirements for a qualified signature.

[ITI describes A1 and A3 certificates](https://www.gov.br/iti/pt-br/assuntos/certificado-digital). A software certificate packaged as PKCS#12 is the initial integration target. Real ICP-Brasil A1 interoperability remains unverified. A3 hardware and remote providers need their own signing integration. Do not export a protected hardware key. For a real transaction, prepare and review the PDF, then use an approved signing environment required by the recipient.

Before making a qualified-signature claim, review the applicable DOC-ICP-15 series in the [ITI policy documents](https://www.gov.br/iti/pt-br/assuntos/legislacao/documentos-principais) alongside [ETSI EN 319 142-1](https://www.etsi.org/deliver/etsi_en/319100_319199/31914201/01.02.01_60/en_31914201v010201p.pdf). Confirm the applicable signature policy, chain of trust, revocation and time evidence, as well as any retention rules. Arrange independent review and authorized tests with the target issuer and relying party. [VALIDAR](https://validar.iti.gov.br/) is an external ITI validation service. Submitting a document discloses it to another service. Nubo never submits files automatically. A validator result alone cannot decide the legal effect of a transaction.

## Blockchain research

[OriginalMy's OMySign documentation](https://originalmy.readthedocs.io/pt-br/latest/20-contratos.html) describes blockchain certification in a contract workflow. [Signatura](https://signatura.co/) describes recording signatures on a blockchain. These are vendor descriptions. Their implementations and legal claims have not been independently evaluated here.

[OpenTimestamps](https://github.com/opentimestamps/opentimestamps-client) creates separate proof files using Bitcoin attestations. [Blockcerts](https://www.blockcerts.org/guide/) focuses on issuing and checking credentials. A timestamp proof can help establish that a specific file existed by a certain time. It cannot on its own prove consent, the identity of the signer, certificate status, or the exact time someone signed.

**Recommendation** — first validate the certificate workflow and evaluate trusted timestamps accepted by the recipient. No blockchain, wallet, cryptocurrency or external timestamp integration ships here. If users later need an independent proof of existence, evaluate an explicitly opt-in receipt for the final signed bytes, kept alongside the PDF. Never modify a signed file to insert a receipt. Keep documents, identifiers and individual document hashes off public ledgers. Assess linkability, permanence, calendar metadata, availability and privacy obligations before testing any network service.

## Reproduce the checks

Use Node.js 24, OpenSSL 3, qpdf, Poppler's pdfsig, and the Playwright browsers. The optional co-signature check requires Python 3.11 or later with pyHanko in a virtual environment.

```sh
npm ci
npx playwright install --with-deps chromium firefox webkit
npm run build
node test.mjs
node test-signatures.mjs chromium
node test-signatures.mjs firefox
node test-signatures.mjs webkit
python3 -m venv .venv
. .venv/bin/activate
python3 -m pip install pyHanko==0.38.2
node test-signatures.mjs chromium --cosign
```

[Browser and document checks](../test-signatures.mjs) generate a disposable self-signed identity in a temporary directory. They cover rotated crops, field limits, wrong passwords, out-of-date certificates, canceling review, explicit consent, offline export and byte-identical read-only reopening. Poppler checks signature integrity with certificate trust checking disabled. qpdf checks the file structure. The [co-signature check](../scripts/check-cosign.py) adds a second signature using pyHanko. It trusts only the two temporary certificates for that test and verifies both revisions. None of these tests establish public trust or Brazilian legal acceptance.

Manual checks still needed include Acrobat Reader, macOS Preview, physical mobile devices, assistive technology, real issuer interoperability under controlled conditions and an independent security review. Use only disposable keys for development. Never commit or share a PKCS#12 file, a private key or a password.
