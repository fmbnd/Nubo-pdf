![Nubo PDF — Your documents. Your control.](docs/nubo-banner.png)

# Nubo PDF

[Public 0.4 preview](https://fmbnd.github.io/Nubo-pdf/) · [Open the public editor](https://fmbnd.github.io/Nubo-pdf/editor.html) · [Report a problem](https://github.com/fmbnd/Nubo-pdf/issues/new)

Read, annotate, and export PDFs in your browser. Nubo PDF processes your documents on your device. You can use it without an account or uploading your files.

**This branch is the signature development preview (`0.5.0-dev.3`).** Run it locally to try required signature fields, visual marks and experimental certificate signing. The public site runs a separate build. See the [signature guide and research](docs/digital-signatures.md) for what each workflow proves, the independent checks and the [Brazilian requirements under review](docs/brazil-signature-requirements.md).

**New in this preview.** In the editor, choose **Reader settings → Reader language** for English, Brazilian Portuguese, Spanish or Indonesian. These are partial translations. Select **Review PDF** to check the current copy for seven types of potentially sensitive PDF structures before sharing. This local check does not remove data or guarantee a safe export. See the [road to 1.0](docs/road-to-1.0.md), [market study](docs/market-entry.md) and [competitor tests](docs/competitor-checks.md).

**Use only fictional documents and disposable certificates.** Nubo does not establish certificate trust, revocation status or legal validity. Read the [security policy](SECURITY.md), the [Phase 3 review guide](docs/phase-3-review.md) and the [0.4 checklist](docs/release-0.4-rc.3.md). Nubo uses the [ISC license](LICENSE). Native installers are not available yet.

## Run locally

Install [Node.js 24](https://nodejs.org/) and [Git](https://git-scm.com/downloads), then run the following commands in a terminal.

```sh
git clone --branch feature/signatures https://github.com/fmbnd/Nubo-pdf.git
cd Nubo-pdf
npm ci
npm run dev
```

Open the local address printed in the terminal and choose **Open editor**. To start in the editor, go directly to `/editor.html`.

## Try the editor

![Nubo PDF editor showing Form and Light and three page thumbnails](public/brand/editor.png)

The editor opens [Form and Light](public/Guide.pdf), a three-page sample PDF. Choose **Open PDF** to work on a file from your device.

1. Scroll continuously or switch to one page at a time in **Reader settings**. Use the thumbnails or arrows to navigate. **Fit to width** adjusts the page to your screen.
2. Press **Ctrl F** to find a word. Search ignores case and accents. Use **Enter** and **Shift Enter** to move between matches. Try “daylight” in the sample.
3. Select text and copy it with **Ctrl C**. To mark a passage, select it and choose **Highlight** or press **H**. With a mouse, you can also choose **Highlight** first and drag over the text.
4. Choose **Add note** or press **N** and type your note. Click the page to place it. With a keyboard, press **Enter**, move the marker with the arrow keys and press **Enter** again. Hold **Shift** for finer movements. **Esc** cancels placement.
5. Choose **Annotations** or press **A** to find your notes and highlights. Select an item to go to its page. Use the pencil to edit a note or add a comment to a highlight. Use the trash icon to remove the mark. **Undo** and **Redo** also apply to annotations.
6. Choose **Export PDF** to request a download. Check your downloads before closing the tab. For example, `Guide.pdf` becomes `Guide-edited.pdf`.

Use **Dark mode** to dim the interface while preserving the page colors. The theme and scrolling preferences are remembered in this browser when local storage is available. Find all keyboard shortcuts in **Reader settings**. Use Command instead of Ctrl on macOS.

## Editing and privacy tools

Open **Tools** in the editor. Start with the sample or a disposable, unsigned copy. Changes go into the current document history. Use **Undo** to reverse an edit and **Export PDF** to save a separate copy. Inspect the result in a second viewer before sharing.

![The development preview showing the Phase 2 tools in the PDF editor](docs/editor-tools.png)

| Tool | Try it | Limits |
| --- | --- | --- |
| Edit text | On page 1 of the sample, select “Form and Light” and replace it with “Light”. | Check **Preview change** before applying. The editor verifies the font name, embedding status, size, color and position when reopening the edit. An optional uniform reduction of up to 15% can accommodate slightly longer text. Font subsets and complex layouts may prevent edits. |
| Fill forms | Update text, checkboxes, radio buttons and single-choice dropdowns. | Supports common AcroForm fields. Skips password and read-only fields. XFA forms are unsupported. |
| Sign | Draw, type a name or import a PNG or JPEG. Adjust the width and click the page. | Adds a visual mark. It supplies no digital certificate or identity verification. |
| Digital signatures | Add required fields on one or more pages and download a request. To sign, choose a field and review a disposable .p12 or .pfx certificate. | Experimental. Reopen the latest signed copy in Nubo to complete another field. Open **Signature summary** on a completed, supported request. Verify every signer independently. Read the [limitations](docs/digital-signatures.md). |
| Add image | Select a PNG or JPEG up to 15 MB and click to place it. | Re-encodes images at up to 2,048 pixels on the longer side. |
| Edit image | Select a picture by number, preview its location, then move it or select a replacement and choose **Apply image edit**. | Edits one occurrence at a time. Positive offsets move right and down in points. Replacements fit inside the frame without stretching. Groups, clipping paths and tagged images may be unavailable. Existing OCR text stays in place. |
| Organize pages | Move the current page, append a PDF or keep a range such as `1, 3-5`. | Extraction drops bookmarks and document properties. Extraction and deletion remove accessibility structure and links to omitted pages. Use PDFs without layers or interactive forms for append and extraction. Deletion also stops for layered PDFs. |
| Recognize text | Choose Portuguese or English. Recognize one page or scan the document, then review each transcript. | Download plain text per page or make the scans searchable. A document scan skips pages that already contain text. |
| Clear properties | Remove the document information dictionary and catalog XMP after editing. | Does not remove attachments, OCR text, comments or all identifying data. Never use it for redaction. |
| Compress PDF | Check for savings and accept the smaller copy. | Repackages PDF objects. Image quality stays the same and scan sizes may barely change. |

The editor uses [PDFium](https://www.embedpdf.com/docs/pdfium/introduction) for text and image changes, [pdf-lib](https://pdf-lib.js.org/) for document editing and [Tesseract.js](https://github.com/naptha/tesseract.js) for optical character recognition (OCR). The build includes the OCR engine and [English and Portuguese language data](https://github.com/naptha/tessdata) for offline use. See [third-party notices](public/licenses/).

### Make a scan searchable

1. Choose **Tools → Recognize text**. Pick the language printed on the scan, then **Recognize page** or **Recognize document**. The document option processes one page at a time.
2. Check each page with **Review page**. Verify names, dates, amounts and accents against the image. On each line, correct spelling in place or delete stray words. Preserve the line breaks. Use **Restore text** if the result cannot be aligned.
3. Choose **Make page searchable** or the corresponding multi-page button. Press **Ctrl F** or **Command F** to check the result. Use **Undo** to remove this change or **Export PDF** to keep it. **Download text** exports a separate unencrypted transcript of the selected page.

Anyone who can open the exported PDF can extract its OCR text, including your corrections. Editing a picture leaves any earlier text layer in the file. A text layer is unsuitable for redaction. The current implementation supports Western European text through the PDF WinAnsi encoding. Unsupported characters require correction or a plain-text download.

See [editing checks and remaining review work](docs/editing-quality.md) for reproducible cases and limits.

## Drafts and offline access

**Drafts are off by default for each document.** Choose **Reader settings → Enable drafts for this PDF** to save a full, unencrypted copy in this browser’s IndexedDB. Nubo saves the latest version and page after each completed edit. **Draft saved** confirms the local write. Protecting a copy leaves this draft unencrypted. Choose **Delete local draft** in the protection dialog to delete it and turn off automatic saving after confirmation. Open **Reader settings → Restore** after a reload. Use the trash icon to delete a draft and stop saving it. Anyone with access to this browser profile may be able to read these copies.

The undo history stays in memory and keeps up to 16 versions. A 48 MiB budget evicts older snapshots first. The current and previous versions can exceed that budget so one undo remains available. Recovering a draft starts a new history. Nubo warns when a draft write fails or another tab changed the draft. Export a separate copy in that case. Browser storage can be cleared or evicted. Drafts are disabled for documents unlocked in Nubo. Closing the tab without a draft or an export can lose edits.

**Offline use** works in a production build over HTTPS or localhost. Open the editor online once and wait for **Offline ready** in **Reader settings**. Reopen the same editor address in the same browser profile. The service worker caches only the published app files and the example PDF. Personal documents are excluded from this cache. After an update, close all tabs for this site and reopen the editor to load the new version.

## Protect a copy (experimental)

Use **Protect** over HTTPS or on localhost. The original and earlier copies are untouched. **Export PDF** downloads unencrypted content from an editable document.

- **Password** is selected by default. It creates a standard password-protected PDF with AES-256. New PDF passwords use Unicode NFKC normalization. Choose a long, unique password, confirm it, then select **Protect with password** and **Download protected PDF**. Open the file with **Open PDF**. Nubo supports reading, searching and saving the encrypted copy unchanged. Editing and drafts stay disabled.
- **Recipient key** creates a separate `.pdf.age` container with a recipient key and hybrid post-quantum encryption (ML-KEM-768 and X25519). The [age format](https://age-encryption.org/) requires a compatible tool. Use the steps below.

1. For personal use, select **Recipient key → Create keys**. Use a unique, randomly generated passphrase. Download both keys and keep the encrypted private key separate from your passphrase. When sending to someone else, ask for their public key instead.
2. Under **Encrypt**, select the recipient’s public key file. Compare the full fingerprint with them through a trusted channel. Select **Encrypt copy**, then **Download encrypted copy**.
3. Test **Unlock** with the downloaded `Protected.pdf.age`, the matching encrypted private key and its passphrase. Only the key holder can do this. Ordinary PDF viewers need the decrypted PDF.

**Keep a backup.** Nubo cannot recover a lost key or passphrase. The original PDF and previous exports remain unchanged. Read the [protection guide](PROTECTION.md) before relying on this experimental feature.

## Current limitations

- Use unsigned PDFs without passwords for editing. Password-protected PDFs open for reading only. Large scans can exceed available memory, especially on phones. The preview switches to read-only mode if it detects a signature indicator, cannot verify a stream length or cannot inspect a file. A supported request with empty fields offers a separate signing action. Nubo checks the integrity of prior revisions during co-signing. Certificate trust, revocation and legal acceptance remain unverified.
- Notes wrap within the visible page and shift inward near the edge. Shorten the text if it cannot fit. The original text stays in place.
- Selection and search require a usable text layer. **Recognize text** can add a layer to scans. A mixed page with existing text is skipped to avoid duplicates. Text order and alignment depend on the PDF. Notes currently use a Latin font.
- New notes and highlights are standard PDF `FreeText` and `Highlight` annotations with appearance streams. Compatible readers can display and edit them. Reopen an exported copy in Nubo to manage supported Nubo marks. Marks from versions through `0.4.0-dev.3` are part of the page itself. The annotation list excludes third-party, locked and unsupported annotations. Some readers can hide comments or omit them when printing.
- **Check comments before sharing.** Annotation text and modification times travel with the PDF. Clear properties leaves them intact. Removing a mark from the working copy leaves earlier downloads and undo history available. Find searches the page text. Use **Annotations** to review comments.
- **Delete page** removes links and bookmarks to the deleted page. **Extract pages** builds a new page tree in the requested order. Both preserve page labels, trim unused images, forms, patterns, property lists, shadings and graphics states from supported resource tables, and remove unreachable objects. Missing initial labels use decimal numbers. Extra ranges after the last page are ignored. Moving a page preserves inherited fonts, page boxes and rotation. Appending resolves supported named links within the incoming document.
- **Some files are refused.** Nubo stops when it cannot verify which graphics to keep or when inspected drawing instructions and inline image data exceed the 64 MiB decoding budget. The scanner handles Flate and simple uncompressed inline images. It refuses uncertain image boundaries and unsupported filters when checking named resources. Chained actions, article threads, form widgets and shared content streams can also prevent a selection. Keep the original. Shared assets, undo history and earlier drafts can retain information.
- **Tagged documents lose their accessibility structure during deletion and extraction.** Keep the original and check reading order and accessibility before sharing. Removing tags can change copied text, including line-end hyphens. Extraction also drops document output color profiles and PDF/A compliance.
- **Never use these tools for redaction.** Earlier revisions, hidden objects and metadata may still contain private information.

## Host the website and editor

Run `npm ci` and `npm run build` with Node.js 24. Serve the contents of `dist/` over HTTPS. The site works at the domain root or in a subdirectory such as `/Nubo-pdf/`. The home page is `index.html` and the editor is `editor.html`. Both use relative URLs. No backend is required.

The [hosting guide](hosting/README.md) covers managed static hosting, Caddy with automatic HTTPS and rollback. Run `python3 scripts/package-host.py` after the build to create both ZIPs and `SHA256SUMS` in `host-package/`. On pushes to `phase-3`, the hosting job makes the tested packages available as a GitHub Actions artifact for 14 days. It does not deploy the site.

The production HTML includes a Content Security Policy with `connect-src 'self'`. The preview server and the generated `_headers` file also set response headers for workers, framing, referrers and MIME types. Configure your server explicitly if it ignores `_headers`. Run the [hosting check](docs/phase-3-review.md#check-a-hosting-origin) against the final deployment and inspect any injected scripts. A hosting provider can log visits, set cookies or modify delivered code. Local development with Vite does not enforce the production policy.

- On [Cloudflare Pages](https://developers.cloudflare.com/pages/get-started/git-integration/), connect the repository, use `npm run build` and set the output directory to `dist`. For a manual deployment, [Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/) accepts a ZIP with `index.html` at its root. Choose Git integration from the start if you want automatic updates.
- On [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages), select GitHub Actions as the publishing source and configure a Pages workflow to build the project and upload `dist/` as the Pages artifact. GitHub Pages does not apply custom `_headers` rules. A deployment needs a host that sends the required response headers to pass the hosting check.

## Roadmap

See the [four phases](PRODUCT.md) and the [Phase 4 research proposal](docs/phase-4-security.md) on verifiable revision histories and post-quantum signatures. The reader has no blockchain or cryptocurrency dependency.

## Test and contribute

After installing dependencies, run the Chromium suite and the optional large-document test.

```sh
npx playwright install chromium
npm test
npm run test:large
```

The [signature checks](docs/digital-signatures.md#reproduce-the-checks) run separately using `npm run test:signatures` with OpenSSL 3, qpdf and Poppler. Optional pyHanko tests verify both signing orders and a three-signature round trip using synthetic credentials.

The main suite builds the production site and opens the editor from the home page, checks the thumbnail and zoom controls, navigates the sample, cancels a page deletion, adds a note and a highlight, then uses undo and redo. It reopens the export and checks the filename, title, and page count. It also exercises search, selection, keyboard shortcuts, dark mode, draft restoration and offline export. The [editing tests](test-editing.mjs) use an offline browser to check replacement and overflow handling, page order, exported form values, signatures, images, compression and two OCR languages, repeated image resources, rotated scans, search after reloading an export and duplicate layer prevention. The protection tests check that a protected copy reopens byte for byte. They also cover an incorrect passphrase, a mismatched key, a modified file and rejection of classic-only public keys. [GitHub Actions](https://github.com/fmbnd/Nubo-pdf/actions) runs the build and Chromium test on Linux, Windows, and macOS.

To repeat the browser compatibility checks locally, run `npx playwright install firefox webkit` followed by `npm run test:compat`. These checks run the editing suite, including image editing and OCR, plus page selection, signature detection, local draft deletion, offline PDF passwords and hybrid file protection. See the [review guide](docs/phase-3-review.md) for independent file checks.

The [annotation tests](test-annotations.mjs) check editable markup, obsolete appearances, locked objects and page assembly. See the [independent annotation check](scripts/check-annotations.py) for a round trip through MuPDF. The [selection compatibility checks](scripts/check-selection-compat.py) use libqpdf 12 to reopen compacted selections without automatic repair. The [graphics tests](test-page-graphics.mjs) cover shared image tables, nested forms, page inheritance, labels and hidden layers. The [shared resource tests](test-shared-resources.mjs) check nested patterns, property lists, shadings, graphics states, stamp appearances, the decoding limit and incomplete labels. The [rendering checks](scripts/check-page-rendering.py) compare LibreOffice and Cairo exports in MuPDF and inspect stored image objects. See [checks on public PDFs](docs/generator-checks.md) for Word, Quartz, InDesign and scanned pages. The [page selection tests](test-page-selection.mjs) cover links to omitted pages, retained destinations, structure tags, bookmark pruning and signed inputs passed directly to edit functions. The [safety tests](test-safety.mjs) check the Web Crypto dependency on each password export, fail-closed behavior, read-only signature handling, removal of orphan streams, retained bookmarks and form fields, long notes near a page edge and keyboard focus after closing dialogs. Use [private reporting](SECURITY.md) for security issues.

To [report a bug](https://github.com/fmbnd/Nubo-pdf/issues/new), include your operating system, browser version, steps to reproduce, expected result, and actual result. Only share sample files with fictional data.

For a code contribution, see the [product priorities and test criteria](PRODUCT.md) and the [visual identity guide](BRAND.md). Explain which problem your change solves and include a test.
