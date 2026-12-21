![Nubo PDF — Your documents. Your control.](docs/nubo-banner.png)

# Nubo PDF

[Try the public 0.2 alpha](https://nubo-pdf.boundlessllama6.chatgpt.site) · [Open the editor](https://nubo-pdf.boundlessllama6.chatgpt.site/editor.html) · [Report a problem](https://github.com/fmbnd/Nubo-pdf/issues/new)

Read, annotate, and export PDFs in your browser. Nubo PDF processes your documents on your device. You can use it without an account or uploading your files.

Nubo PDF 0.2 is an open-source web prototype under the [ISC license](LICENSE). Native desktop installers are not available yet.

## Run locally

Install [Node.js 24](https://nodejs.org/) and [Git](https://git-scm.com/downloads), then run the following commands in a terminal.

```sh
git clone https://github.com/fmbnd/Nubo-pdf.git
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
4. Choose **Add note**, type a note and click the page to place it. Undo, redo, rotate and delete are available in the toolbar.
5. Choose **Export PDF** to request a download. Check your downloads before closing the tab. For example, `Guide.pdf` becomes `Guide-edited.pdf`.

Use **Dark mode** to dim the interface while preserving the page colors. The theme and scrolling preferences are remembered in this browser when local storage is available. Find all keyboard shortcuts in **Reader settings**. Use Command instead of Ctrl on macOS.

## Drafts and offline access

**Drafts are off by default for each document.** Choose **Reader settings → Enable drafts for this PDF** to save a full, unencrypted copy in this browser’s IndexedDB. Nubo saves the latest version and page after each completed edit. **Draft saved** confirms the local write. Open **Reader settings → Restore** after a reload. Use the trash icon to delete a draft and stop saving it. Anyone with access to this browser profile may be able to read these copies.

The undo history stays in memory and covers up to 16 versions. Recovering a draft starts a new history. Nubo warns when a draft write fails or another tab changed the draft. Export a separate copy in that case. Browser storage can be cleared or evicted. Drafts are disabled for documents unlocked in Nubo. Closing the tab without a draft or an export can lose edits.

**Offline use** works in a production build over HTTPS or localhost. Open the editor online once and wait for **Offline ready** in **Reader settings**. Reopen the same editor address in the same browser profile. The service worker caches only the published app files and the example PDF. Personal documents are excluded from this cache. After an update, close all tabs for this site and reopen the editor to load the new version.

## Protect a copy (experimental)

**Export PDF** downloads a regular, unencrypted PDF. For an encrypted copy, choose **Protect** over HTTPS or on localhost. Nubo uses the open [age format](https://age-encryption.org/) with hybrid post-quantum encryption (ML-KEM-768 and X25519).

1. For personal use, select **Create keys**. Use a unique, randomly generated passphrase. Download both keys and keep the encrypted private key separate from your passphrase. When sending to someone else, ask for their public key instead.
2. Under **Encrypt**, select the recipient’s public key file. Compare the full fingerprint with them through a trusted channel. Select **Encrypt copy**, then **Download encrypted copy**.
3. Test **Unlock** with the downloaded `Protected.pdf.age`, the matching encrypted private key and its passphrase. Only the key holder can do this. Ordinary PDF viewers need the decrypted PDF.

**Keep a backup.** Nubo cannot recover a lost key or passphrase. The original PDF and previous exports remain unchanged. Read the [protection guide](PROTECTION.md) before relying on this experimental feature.

## Current limitations

- Use small, unsigned PDFs without passwords. Editing a signed file can invalidate its digital signatures.
- Notes add text to the page. The original text stays in place.
- Selection and search require a usable text layer. Image-only scans need OCR, planned for [Phase 2](PRODUCT.md). Text order and alignment depend on the PDF. Notes currently use a Latin font.
- Highlights and notes are embedded in page content. They cannot be edited as standalone comments after export.
- **Never use highlights or notes to redact sensitive information.** The underlying content remains recoverable.

## Host the website and editor

Run `npm ci` and `npm run build` with Node.js 24. Serve the contents of `dist/` over HTTPS. The site works at the domain root or in a subdirectory such as `/Nubo-pdf/`. The home page is `index.html` and the editor is `editor.html`. Both use relative URLs. No backend is required.

- On [Cloudflare Pages](https://developers.cloudflare.com/pages/get-started/git-integration/), connect the repository, use `npm run build` and set the output directory to `dist`. For a manual deployment, [Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/) accepts a ZIP with `index.html` at its root. Choose Git integration from the start if you want automatic updates.
- On [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages), select GitHub Actions as the publishing source and configure a Pages workflow to build the project and upload `dist/` as the Pages artifact. The existing test workflow only checks the build.

## Roadmap

See the [four phases](PRODUCT.md) and the [Phase 4 research proposal](docs/phase-4-security.md) on verifiable revision histories and post-quantum signatures. The reader has no blockchain or cryptocurrency dependency.

## Test and contribute

After installing dependencies, run the browser test.

```sh
npx playwright install chromium
npm test
```

The suite builds the production site and opens the editor from the home page, checks the thumbnail and zoom controls, navigates the sample, cancels a page deletion, adds a note and a highlight, then uses undo and redo. It reopens the export and checks the filename, title, and page count. It also exercises search, selection, keyboard shortcuts, dark mode, draft restoration and offline export. The protection tests check that a protected copy reopens byte for byte. They also cover an incorrect passphrase, a mismatched key, a modified file and rejection of classic-only public keys. [GitHub Actions](https://github.com/fmbnd/Nubo-pdf/actions) runs the build and Chromium test on Linux, Windows, and macOS.

To [report a bug](https://github.com/fmbnd/Nubo-pdf/issues/new), include your operating system, browser version, steps to reproduce, expected result, and actual result. Only share sample files with fictional data.

For a code contribution, see the [product priorities and test criteria](PRODUCT.md) and the [visual identity guide](BRAND.md). Explain which problem your change solves and include a test.
