# Editing quality in the 0.3 development preview

Run `npm ci`, `npx playwright install chromium` and `npm test` with Node.js 24. The [editing suite](../test-editing.mjs) uses the production build with a fresh browser profile. After the offline cache is ready, the test disables the network, reloads the editor and exercises local files. It reports unexpected origins and HTTP methods.

## Reproducible checks

| Scenario | Expected result |
| --- | --- |
| Replace the sample heading with “Form and Light 1” | The original Inter heading font stays embedded. With fitting enabled, the preview shows a reduction from 61 to about 56.27 points. Undo restores the original. A replacement that exceeds the allowed reduction fails. |
| Draw one red square image twice on a page, replace the second occurrence with a blue square and move it right | The saved copy shows the first red square, a clear space at the previous second position and a blue square at the new position. Check the rendered pixels after reopening the download. |
| Recognize two image-only pages and one page with existing text | Only the first two receive a layer. The second scan has a 90-degree rotation and a cropped page box. After saving and reopening, a search finds both dates. Running recognition over the document again skips all three pages. |
| Correct a word and remove a false detection | Corrections use the original positions. Removing an extra word keeps the remaining boxes aligned. Ambiguous deletions, extra words and changed line counts prompt the user to review the transcript. |

## Independent rendering checks

For a second rendering engine, use Poppler on synthetic documents. Replace the filenames below with the image-only source and its searchable export.

```sh
pdftoppm -cropbox -r 120 -png original.pdf original
pdftoppm -cropbox -r 120 -png searchable.pdf searchable
pdftotext -cropbox -bbox searchable.pdf words.html
pdffonts edited.pdf
```

Compare the rendered images page by page at the same resolution. Inspect the coordinates in `words.html` against the visible words. Verify font names and embedding with `pdffonts`. Text extraction alone cannot confirm visual fidelity.

In the three-page test, the rendered PNGs matched byte for byte before and after OCR. In a separate Portuguese example, the recognizer mistook the logo for a word. After removing it in the review screen, the 68 extracted tokens matched the reference text, including accents, dates and a currency amount. These clean, synthetic samples do not establish accuracy on real-world scans.

## Checks still needed

- Test photographed pages, low contrast, handwriting, rotated text inside a page, columns and large files. Measure memory consumption, latency and cancellation behavior on low-memory devices.
- Inspect complex font subsets, transparent images and forms in multiple readers. Check that users notice stale OCR after changing a picture. Review bookmark and form preservation during page extraction.
- For the independent security review before 1.0, give the reviewer a pinned build and synthetic files. Ask them to trace document and key access through workers, browser storage, downloads and network requests. Include opted-in drafts, unencrypted transcripts, hidden text, signed files and interrupted operations. Record scope, reviewer, findings, fixes and retest results before publishing any assurance claim.

The automated tests cover functionality. An independent security audit remains pending.
