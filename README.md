![Nubo PDF — Your documents. Your control.](docs/nubo-banner.png)

# Nubo PDF

Read, annotate, and export PDFs in your browser. Nubo PDF processes your documents on your device. You can use it without an account or uploading your files.

This is an open-source web prototype under the [ISC license](LICENSE). Native desktop installers are not available yet.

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

1. Use the page thumbnails or the **Previous page** and **Next page** buttons to navigate. On larger screens you can hide the thumbnails. **Fit to width** adjusts the page to the available space.
2. Select **Add note**, type a note in the toolbar, and click where it should appear.
3. Select **Highlight** and click where the yellow strip should start. The strip has a fixed width.
4. Use **Undo** and **Redo** to review changes. You can also rotate or delete pages.
5. Choose **Export PDF** to download a copy. For example, `Guide.pdf` becomes `Guide-edited.pdf`.

**Export before closing or refreshing the tab.** Nubo PDF keeps up to 16 versions in memory. Closing the tab discards your edits.

## Protect a copy (experimental)

**Export PDF** downloads a regular, unencrypted PDF. For an encrypted copy, choose **Protect** over HTTPS or on localhost. Nubo uses the open [age format](https://age-encryption.org/) with hybrid post-quantum encryption (ML-KEM-768 and X25519).

1. For personal use, select **Create keys**. Use a unique, randomly generated passphrase. Download both keys and keep the encrypted private key separate from your passphrase. When sending to someone else, ask for their public key instead.
2. Under **Encrypt**, select the recipient’s public key file. Compare the full fingerprint with them through a trusted channel. Select **Encrypt copy**, then **Download encrypted copy**.
3. Test **Unlock** with the downloaded `Protected.pdf.age`, the matching encrypted private key and its passphrase. Only the key holder can do this. Ordinary PDF viewers need the decrypted PDF.

**Keep a backup.** Nubo cannot recover a lost key or passphrase. The original PDF and previous exports remain unchanged. Read the [protection guide](PROTECTION.md) before relying on this experimental feature.

## Current limitations

- Use small, unsigned PDFs without passwords. Editing a signed file can invalidate its digital signatures.
- Notes add text to the page. The original text stays in place.
- The viewer renders pages as images. Text selection and search are still on the [roadmap](PRODUCT.md).
- **Never use highlights or notes to redact sensitive information.** The underlying content remains recoverable.

## Host the website and editor

Run `npm ci` and `npm run build` with Node.js 24. Serve the contents of `dist/` over HTTPS. The site works at the domain root or in a subdirectory such as `/Nubo-pdf/`. The home page is `index.html` and the editor is `editor.html`. Both use relative URLs. No backend is required.

- On [Cloudflare Pages](https://developers.cloudflare.com/pages/get-started/git-integration/), connect the repository, use `npm run build` and set the output directory to `dist`. For a manual deployment, [Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/) accepts a ZIP with `index.html` at its root. Choose Git integration from the start if you want automatic updates.
- On [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages), select GitHub Actions as the publishing source and configure a Pages workflow to build the project and upload `dist/` as the Pages artifact. The existing test workflow only checks the build.

## Test and contribute

After installing dependencies, run the browser test.

```sh
npx playwright install chromium
npm test
```

The test opens the editor from the home page, checks the thumbnail and zoom controls, navigates the sample, cancels a page deletion, adds a note and a highlight, then uses undo and redo. It reopens the export and checks the filename, title, and page count. The protection tests check that a protected copy reopens byte for byte. They also cover an incorrect passphrase, a mismatched key, a modified file and rejection of classic-only public keys. [GitHub Actions](https://github.com/fmbnd/Nubo-pdf/actions) runs the build and Chromium test on Linux, Windows, and macOS.

To [report a bug](https://github.com/fmbnd/Nubo-pdf/issues/new), include your operating system, browser version, steps to reproduce, expected result, and actual result. Only share sample files with fictional data.

For a code contribution, see the [product priorities and test criteria](PRODUCT.md) and the [visual identity guide](BRAND.md). Explain which problem your change solves and include a test.
