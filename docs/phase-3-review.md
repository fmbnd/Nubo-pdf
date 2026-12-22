# Nubo PDF review guide

Nubo PDF is an open-source browser reader and editor for people who want to work on a file without sending it to a document service. The editor uses React, Vite, PDF.js, PDFium, pdf-lib and Tesseract.js. It loads application files from the hosting origin. Drafts are optional, local and unencrypted. Processing locally still requires trusting the delivered app, browser and device.

## Pick a version

- [Public 0.3 editor](https://nubo-pdf.boundlessllama6.chatgpt.site/editor.html) and [pinned release](https://github.com/fmbnd/Nubo-pdf/tree/v0.3.0) include the Phase 2 tools and experimental hybrid protection.
- [Phase 3 source](https://github.com/fmbnd/Nubo-pdf/tree/phase-3) adds two protection choices and limited metadata cleanup. Use this branch for the following checks.

Use only synthetic files, disposable keys and fresh test passwords. Keep private keys, passwords and personal documents out of chats, bug reports and commits.

## Run the preview

Install Git and Node.js 24. Use a clean directory.

```sh
git clone --branch phase-3 --single-branch https://github.com/fmbnd/Nubo-pdf.git
cd Nubo-pdf
git rev-parse HEAD
npm ci
npx playwright install chromium
npm test
npm run test:large
npm run build
npm exec -- vite preview --host 127.0.0.1 --port 4173 --strictPort
```

Open <http://127.0.0.1:4173/editor.html>. Stop the server with Ctrl+C. On Linux, use `npx playwright install --with-deps chromium` if the computer needs browser libraries. Use the production build to check offline mode.

## Review checklist

1. Open the built-in sample. Search for “daylight”, highlight a passage, undo, redo, export and reopen. Check [editing quality](editing-quality.md) and [large-file measurements](release-0.3.md).
2. Wait for **Offline ready** in **Reader settings**, then disconnect from the network. Reload, import a synthetic PDF, edit and export. Inspect requests and browser storage. Identify which data is saved automatically, which requires opt-in and what remains after closing the tab.
3. Try **Tools → Clear properties** on a synthetic unsigned PDF with author and title fields. Check document properties in another viewer, then undo the change. Inspect annotations, attachments and searchable text separately. This tool has a deliberately narrow scope.
4. Under **Protect → Basic**, set a new password and download the PDF. Open it in another viewer. In Nubo, verify the wrong-password message, successful reading and search, disabled edits and drafts, and unchanged encrypted bytes after **Save copy**.
5. Under **Protect → High**, follow the [protection guide](../PROTECTION.md) to generate test keys, check the public fingerprint, protect and reopen a sample. Verify that the explicit unencrypted export warning appears. Run the optional independent format checks below.
6. Report the commit, operating system, browser, checks actually run, observed results, expected results and reproducible steps. Separate untested questions from observed failures. Do not treat compatibility tests as security certification.

## Optional independent format checks

On macOS or Linux, install [age](https://github.com/FiloSottile/age/releases) with hybrid support and make the `age` executable available on PATH. The reference run used age 1.4.0. With Python 3 and the project dependencies already installed, run these commands from the repository root.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install 'pypdf[crypto]' pexpect
.venv/bin/python scripts/check-interop.py
```

The script uses disposable test credentials and the public sample. It compares page counts and extracted text with pypdf, then checks byte equality between the two age implementations in both directions. The reference run passed all three comparisons. None of these checks requires quantum hardware.

## Remaining work

Secure redaction, metadata beyond the document properties, digital signature verification, key management improvements and independent security review remain open. See [the roadmap](../PRODUCT.md).
