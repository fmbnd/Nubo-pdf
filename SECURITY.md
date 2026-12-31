# Security policy

Nubo PDF is pre-release software. The public 0.3 editor and the Phase 3 development branch have different behavior. Include the exact URL or commit in a report. No version has completed an independent security audit.

## Report a security concern

Do not disclose sensitive details in a public issue, pull request or discussion. Check the [repository Security tab](https://github.com/fmbnd/Nubo-pdf/security) for **Report a vulnerability**. If unavailable, ask the maintainer in a public issue to enable private reporting. Keep that request generic and wait for a private channel before sharing details.

In the private report, include the affected build, operating system, browser, expected behavior, observed behavior and the smallest reproducible example using fictional data. Omit private documents, credentials, keys, personal data and unfiltered browser logs. Please coordinate public disclosure with the maintainer and any affected upstream project.

## Certificate preview

Use disposable credentials and fictional documents only. Never share keys, PKCS#12 files, private certificates or passwords with maintainers, AI tools or public services. A signed PDF contains a public certificate that may identify its holder. This build checks earlier revisions before co-signing supported requests and verifies the new signature against the selected certificate. CPF masking in the review and summary leaves the original certificate data in the PDF. An intact signature alone does not authenticate a person. A supplied root or a supported key purpose does not establish trust or ICP-Brasil compliance. Keep every revision and verify each holder independently. It cannot establish trust, revocation status, authoritative signing time or legal validity. See [the signature guide](docs/digital-signatures.md) before testing.

## Before using the preview

- Use synthetic documents for testing. Keep the original separately and verify every important export with another reader.
- Replace password-protected copies created by the initial 0.4 development preview (`0.4.0-dev.0`) from trusted originals using a trusted tool and fresh passwords. Updating the app does not change earlier downloads. The public 0.3 editor did not offer PDF password export.
- Avoid editing digitally signed originals. The Phase 3 preview opens files with signature indicators or failed inspection in read-only mode. Signature authenticity, certificate trust and timestamps are unverified. The 0.3 release lacks this general editing restriction.
- Review copies made with 0.3 or a preview through `0.4.0-dev.2`. Page selections can include images from omitted pages or expose hidden layers. Moving a page can change its appearance. Recreate sensitive selections from trusted originals and check any copies already shared.
- Selections made through `0.4.0-dev.4` can retain text from omitted pages in shared patterns and property lists. Recreate affected copies from the original and review them before sharing. The current preview trims additional resource tables. Data inside a resource still needed on a retained page can remain.
- Never rely on extracting or deleting a page, clearing properties or covering text to redact information. Earlier copies, drafts, attachments, shared resources and undo history can retain content. The 0.3 release may also keep removed pages in the exported PDF.
- Use a trusted local build when the hosting environment matters. A hosting provider can change delivered code, set cookies or log requests. Browser extensions, downloaded files and local storage are outside the protection of the web app.

See [the protection guide](PROTECTION.md) for key backup, recipient verification and format limits. See [the review guide](docs/phase-3-review.md) for functional and interoperability checks.
