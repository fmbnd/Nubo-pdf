# Nubo PDF review guide

Nubo PDF is an open-source browser reader and editor for people who want to work on a file without sending it to a document service. The editor uses React, Vite, PDF.js, PDFium, pdf-lib, LibPDF and Tesseract.js. It loads application files from the hosting origin. Drafts are optional, local and unencrypted. Processing locally still requires trusting the delivered app, browser and device.

## Pick a version

- [Public 0.3 editor](https://nubo-pdf.boundlessllama6.chatgpt.site/editor.html) and [pinned release](https://github.com/fmbnd/Nubo-pdf/tree/v0.3.0) include the Phase 2 tools and experimental hybrid protection.
- [Phase 3 source](https://github.com/fmbnd/Nubo-pdf/tree/phase-3) adds a password option, read-only handling for detected signatures, page cleanup and limited metadata cleanup. Use this branch for the following checks. See the [third release candidate](release-0.4-rc.3.md) for the scope and remaining manual checks.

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
4. Under **Protect → Password**, set a disposable password containing accented characters. Use a decomposed spelling (NFD) in the first field and a composed one (NFC) in the confirmation field. Check for the normalization notice. Download the PDF and test both spellings in Nubo. With a disposable local draft enabled, check the unencrypted-draft notice, cancel deletion, then confirm it and check both draft stores. Open it in another viewer. In Nubo, verify the wrong-password message, successful reading and search, disabled edits and drafts, and unchanged encrypted bytes after **Save copy**.
5. Under **Protect → Recipient key**, follow the [protection guide](../PROTECTION.md) to generate test keys, check the public fingerprint, protect and reopen a sample. Verify that the explicit unencrypted export warning appears. Run the optional independent format checks below.
6. Use the synthetic form and outline in [the safety tests](../test-safety.mjs). Delete the second page, check the exported streams, verify that the first page retains its field and bookmark, then undo. Check that bookmarks and links to the removed page disappear. Use the [linked and tagged fixtures](../test-page-selection.mjs) to extract `3,1` through **Tools → Organize pages**. Inspect all output objects for the marker exclusive to page 2 and confirm the remaining links work. Verify that the UI discloses the loss of accessibility structure. Unknown references to omitted pages must stop the export. Neither operation provides secure redaction.
7. Open the synthetic signature fixture. Check the read-only label, disabled tools and drafts, keyboard shortcuts and byte equality after **Save copy**. This exercises detection only. It cannot establish the validity of any signature.
8. Verify the production Content Security Policy in both HTML entry points and check response headers separately. Compare a local build with the hosted release only after recording their different versions. A host may inject scripts or cookies.
9. Report the commit, operating system, browser, checks actually run, observed results, expected results and reproducible steps. Separate untested questions from observed failures. Do not treat compatibility tests as security certification.

## Additional browser checks

With Playwright and its host dependencies available, run `npx playwright install firefox webkit` and `npm run test:compat`. The [compatibility suite](../test-compat.mjs) runs the editing suite (including offline text and image edits, forms and OCR), signature detection, extraction, password, draft deletion and recipient-key scenarios. It does not include the entire Chromium suite or cover Safari on Apple devices.

## Optional independent format checks

On macOS or Linux, install [age](https://github.com/FiloSottile/age/releases) with hybrid support and make the `age` executable available on PATH. The reference run used age 1.4.0. With Python 3 and the project dependencies already installed, run these commands from the repository root.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install 'pypdf[crypto]' pexpect
.venv/bin/python scripts/check-interop.py
```

The script uses disposable test credentials and the public sample. It compares page counts and extracted text with pypdf, then checks byte equality between the two age implementations in both directions. The reference run passed all three comparisons. None of these checks requires quantum hardware.

To check page removal and extraction independently, install Poppler with `pdftotext` on PATH. Both Python scripts also run structural checks when `qpdf` is available. The page selection script generates its own three-page ReportLab fixtures, examines the remaining form, bookmarks and links with pypdf, checks object slots and decoded streams with MuPDF and compares visible text using Poppler.

```sh
.venv/bin/python -m pip install reportlab PyMuPDF
.venv/bin/python scripts/check-page-selection.py
```

## Review editable annotations

Use the production build and a disposable PDF. Use **N** to enter a note, **Enter** to position it, arrow keys to move the marker and **Enter** to place it. Check **Shift** plus an arrow for fine adjustment and **Esc** for cancellation. Select a passage and press **H**. Open **Annotations** with **A**, edit the note and add a comment to the highlight. Remove one item, undo, redo, then export. Confirm the bytes of a signed original remain unchanged and the annotation controls are unavailable.

Reopen the copy. Verify that the list shows the expected comments and page numbers. Check the file in a second reader with comments enabled and disabled. Check the print preview separately. Older Nubo marks are embedded in page content and cannot be converted back into comments.

Run this check in the Python environment above with pypdf and PyMuPDF installed.

```sh
.venv/bin/python scripts/check-annotations.py
```

The test compares page streams before and after markup, reads annotations with pypdf, renders each rotation with MuPDF, changes a note in MuPDF and reopens it in Nubo. It also verifies removal of the highlight. The optional password interoperability check includes a note with accented text. To check Acrobat Reader, Apple Preview and paper output, generate the [printable sample](annotation-review.md). Foxit compatibility also needs a separate run.

## Test other PDF generators

Install LibreOffice Writer, Poppler (including `pdftocairo`) and qpdf. Set `SOFFICE` to the path of the LibreOffice executable if it is outside PATH. Use the virtual environment above.

```sh
.venv/bin/python -m pip install python-docx Pillow
.venv/bin/python scripts/check-page-rendering.py
```

The script creates a synthetic DOCX with three distinct images and exports it with LibreOffice. It also generates a Cairo copy, a nested page tree with inherited fonts, rotation and page boxes, and a simulated grayscale scan with JPEG images. A hardware scanner may produce a different file structure. It checks extraction, deletion and movement for each source. MuPDF compares page pixels, text and geometry. The script inspects every stored image in the output against the images actually drawn on the selected pages. qpdf checks structure when installed. The shared-resource check compares pattern rendering and looks for the omitted markers in stored objects and decoded streams. See [public sample results](generator-checks.md) for separate Word, Quartz, InDesign and scanner tests.

The [graphics fixtures](../test-page-graphics.mjs) cover nested forms, multiple content streams, false matches in strings, retained labels, unverified image references and a disabled layer. In the editor, confirm extraction of the layered file stops with an explanation and that exporting the untouched document returns the original bytes. Repeat with a PDF exported by an unrelated application.

## Focus, privacy and resource cleanup

- From each of **Annotations**, **Tools**, **Protect** and **Reader settings**, press Escape and check that focus returns to the opening control. Repeat with the close button. Focus **Find**, press A, then Escape. Focus should return to **Find**.
- Confirm the extraction warning mentions loss of PDF/A compliance and accessibility structure. Export an annotated document after **Clear properties**. Check the notice that comments and dates remain in the file.
- Run [shared resource checks](../test-shared-resources.mjs) with `npm test`. The fixtures include nested property lists, a stamp, unused patterns and shadings, missing names, duplicate labels and a selection exceeding 64 MiB of decoded instructions. Confirm that errors identify the original page when possible.
- CI uses Chromium on Linux, Windows and Intel macOS 15, plus Firefox and WebKit on Linux. After the Chromium suite the hosted Mac runs [a desktop Safari smoke test](../scripts/check-safari.py) using Apple’s SafariDriver. Check the Safari step in the exact candidate run for import, note editing, export, reopening and the [Apple PDFKit round trip](../scripts/check-pdfkit.swift). For separate local Firefox and WebKit processes, run `npm run build` once, then `node test-compat.mjs firefox` and `node test-compat.mjs webkit`. They default to ports 5308 and 5309.

## Check selection compatibility with libqpdf 12

Use Python 3.12 with the dependencies above. The CI wheel for Linux includes libqpdf 12.4.2. The script prints the loaded version and requires major version 12 or later.

```sh
.venv/bin/python -m pip install pikepdf==10.17.0
.venv/bin/python scripts/check-selection-compat.py
```

The [fixtures](../test-selection-compat.mjs) exercise a large gap in the object table, a compressed stream ending in a carriage return, and inline images whose pixels include a false end marker. Both the raw and Flate versions must keep the drawing instructions after the real image. The checks reopen output with recovery disabled, compare pixels, and verify the compact object table.

## Evidence and limits

The [safety tests](../test-safety.mjs) exercise the current password writer with a fixed clock and the platform randomness provider. They require a fresh call on each export, distinct files, and no output when the provider is missing or fails. The browser tests cover offline password export and reading with a non-ASCII test password. The independent checks below the browser checklist cover file compatibility. These results do not establish cryptographic security, certify the app or cover every reader, input or hosting environment.

## Remaining work

Secure redaction, metadata beyond the document properties, digital signature verification, key management improvements and independent security review remain open. See [the roadmap](../PRODUCT.md).

## Check a hosting origin

From a clean checkout of the exact deployed revision with Node.js 24, run these commands. The first check starts and stops a local preview. Replace the example origin in the last command with the actual HTTPS deployment root, including the trailing slash.

```sh
npm ci
npx playwright install chromium
npm run build
node scripts/check-host.mjs
node scripts/check-host.mjs https://example.org/
```

The [script](../scripts/check-host.mjs) opens the built-in guide in a fresh Chromium profile. It compares both HTML responses, headers from `dist/_headers`, scripts, the service worker and every cached file against this build. The cache check covers PDFium, language data, styles, fonts, images and the guide. For language archives served with gzip content encoding it also accepts the exact decompressed bytes. It flags observed cross-origin or non-GET requests, Set-Cookie headers and stored cookies. It then takes the browser offline, reloads the editor, rotates page 2 and reads the exported PDF to confirm page count and rotation. No personal document is needed.

The [hosting job](../.github/workflows/test.yml) also tests the [Caddy package](../hosting/README.md) over HTTPS on loopback. It verifies private configuration files stay outside the web root and checks the response to POST. It alters a temporary copy of the Portuguese OCR dictionary and requires the hosting check to flag that exact file. The real package stays unchanged.

Investigate every difference, including redirects and host modifications. A different version will fail the comparison. A pass describes only this visit and cannot rule out server logging or different behavior for other visitors. Inspect the final deployment separately after any hosting change.
