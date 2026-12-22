# Nubo PDF 0.3

[Open the editor](https://nubo-pdf.boundlessllama6.chatgpt.site/editor.html) or check out [v0.3.0](https://github.com/fmbnd/Nubo-pdf/tree/v0.3.0). This browser release completes the first implementation of the Phase 2 editing tools.

## What changed

- Use **Tools** for text and image replacement, handwritten signatures, new images, common form fields, page organization, lossless structural compression and Portuguese or English OCR.
- Review the OCR transcript before adding an invisible search layer. Anyone with access to the PDF can copy that layer. Editing visible content does not redact hidden information.
- Open a document once and wait for **Offline ready** in Reader settings. If an older version is still visible, close all Nubo tabs and reopen the editor online.
- Large files now use fewer undo snapshots. The newest two versions are retained even when they exceed the 48 MiB snapshot budget. The maximum remains 16 versions. The sidebar renders previews near its visible area and larger files defer page initialization.

## Large-document test

Run `npm run test:large` after installing dependencies and Chromium. The test opens a synthetic document, finds a unique phrase, jumps to the end, rotates the final page, undoes and redoes the change, and reopens the downloaded file. The 500-page fixture includes an 8 MiB inert attachment to exercise byte retention across 15 edits. A second 500-page file reuses one raster image to test cancellation of document OCR.

| Pages | First visible text before / after | Jump to final page before / after | Page buffer storage after edits before / after |
| --- | --- | --- | --- |
| 10 | 313 / 211 ms | 87 / 106 ms | 1.7 / 1.7 MiB |
| 100 | 426 / 281 ms | 133 / 117 ms | 1.8 / 1.8 MiB |
| 500 | 2,033 / 2,058 ms | 91 / 42 ms | 131.7 / 50.5 MiB |

These are single Linux Chromium runs on the same machine, first on `ae34744` and then with the release changes. The timings include local file selection and vary across runs. Chromium reports page backing storage through `Runtime.getHeapUsage` after garbage collection. This excludes other processes and is not a measurement of total browser memory. The largest fixture used about 62% less backing storage after editing. Opening time for that fixture was essentially unchanged.

## Scope

The [editing checks](editing-quality.md) describe coverage and known limitations. Test a copy in a second viewer, especially with unusual fonts, forms, links, bookmarks, signed documents or complex scans. The image fixture does not model 500 different high-resolution photographs. Native installers, secure redaction and certificate-based signing are outside this release. Hybrid encryption remains experimental pending independent review.
