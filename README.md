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

Open the local address printed in the terminal. To build the web app for deployment, run `npm run build`. Vite writes the output to `dist/`.

## Try the editor

The app opens a [three-page sample PDF](public/Guide.pdf). Choose **Open PDF** to work on a file from your device.

1. Use the page thumbnails or the **Previous page** and **Next page** buttons to navigate.
2. Select **Add note**, type a note in the toolbar, and click where it should appear.
3. Select **Highlight** and click where the yellow strip should start. The strip has a fixed width.
4. Use **Undo** and **Redo** to review changes. You can also rotate or delete pages.
5. Choose **Export PDF** to download a copy. For example, `Guide.pdf` becomes `Guide-edited.pdf`.

**Export before closing or refreshing the tab.** Nubo PDF keeps up to 16 versions in memory. Closing the tab discards your edits.

## Current limitations

- Use small, unsigned PDFs without passwords. Editing a signed file can invalidate its digital signatures.
- Notes add text to the page. The original text stays in place.
- The viewer renders pages as images. Text selection and search are still on the [roadmap](PRODUCT.md).
- **Never use highlights or notes to redact sensitive information.** The underlying content remains recoverable.

## Test and contribute

After installing dependencies, run the browser test.

```sh
npx playwright install chromium
npm test
```

The test navigates the sample, cancels a page deletion, adds a note and a highlight, then uses undo and redo. It reopens the export and checks the filename, title, and page count. [GitHub Actions](https://github.com/fmbnd/Nubo-pdf/actions) runs the build and Chromium test on Linux, Windows, and macOS.

To [report a bug](https://github.com/fmbnd/Nubo-pdf/issues/new), include your operating system, browser version, steps to reproduce, expected result, and actual result. Only share sample files with fictional data.

For a code contribution, see the [product priorities and test criteria](PRODUCT.md). Explain which problem your change solves and include a test.
