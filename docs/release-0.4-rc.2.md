# Nubo PDF 0.4.0-rc.2

This is a candidate for local testing on `phase-3`. The public site remains on 0.3. Use non-confidential samples and keep the originals.

## Changes since RC.1

- Extraction and deletion now recognize Flate and simple uncompressed inline images alongside named graphics. The scanner uses a verified compressed stream boundary or the exact row length. It refuses an uncertain boundary. [Pako 2.2.0](../public/licenses/Pako.txt) supplies streaming inflate.
- Page selections receive consecutive object numbers after the removal checks. Nubo rewrites references in dictionaries, arrays, stream dictionaries and the trailer. It reopens the output and checks the page order and reachable objects.
- When pdf-lib drops a final line break that belongs to a stream with an indirect length, Nubo checks the original byte range against the declared length. It stops on an unexplained mismatch. This protects compressed content when rewriting a file.

## Local comparison

The Linux comparison used the 67 [ICDAR 2013 competition PDFs](https://github.com/tabulapdf/tabula-java/tree/2cdf3b4fd3f7e921dca8cc6814cdd9316be40f0f/src/test/resources/technology/tabula/icdar2013-dataset), [should_detect_rulings](https://github.com/tabulapdf/tabula-java/blob/2cdf3b4fd3f7e921dca8cc6814cdd9316be40f0f/src/test/resources/technology/tabula/should_detect_rulings.pdf) and [scotus-transcript-p1](https://github.com/jsvine/pdfplumber/blob/af4c1b149d736e876197c345a6b0378d17b3d189/tests/pdfs/scotus-transcript-p1.pdf). No third-party PDF is bundled. Each operation starts with the original. Counts measure completed exports before independent validation.

| Operation | Attempts | RC.1 exports | RC.2 exports |
| --- | ---: | ---: | ---: |
| Extract page 1 | 69 | 64 | 66 |
| Delete page 2 | 54 | 51 | 54 |
| Move page 1 after page 2 | 54 | 54 | 54 |

All 174 RC.2 exports opened without recovery or syntax warnings in pikepdf 10.17.0 with libqpdf 12.4.2. MuPDF compared 462 output pages at 72 dpi with their original counterparts. Page size, rotation, extracted text and pixels matched. Some source files already produce MuPDF diagnostics. The three rejected extractions use optional content layers. Keeping them blocked avoids revealing hidden content.

- The inline image cases are `us-007`, `us-010` and `us-011a`. The first has a pattern on page 3.
- Both single-page extracts previously rejected by libqpdf 12 opened with recovery disabled. Their highest retained object numbers dropped from 4,341 to 24 and from 2,264 to 7, respectively.
- The indirect length fix removed new stream warnings after moving or deleting a page in `us-031a`.

These results cover this sample set. See the separate [Word, Quartz, InDesign and scan checks](generator-checks.md) for known text changes after tag removal. Page selection does not provide secure redaction. PDF/A compliance and the original accessibility structure can be lost.

## Before a stable release

1. Follow the [review guide](phase-3-review.md) and check [CI for this exact commit](https://github.com/fmbnd/Nubo-pdf/actions/workflows/test.yml?query=branch%3Aphase-3), including the desktop Safari step. The [RC.1 run](https://github.com/fmbnd/Nubo-pdf/actions/runs/51432478238) passed after the hosted Mac job was retried.
2. Complete the [annotation and paper print checks](annotation-review.md) in Adobe Acrobat Reader and Apple Preview. Record editing and reopening separately. Rich text or replies added by a desktop reader may leave a note visible but unavailable for editing in Nubo.
3. Check with a screen reader. Confirm the actual deployment headers, scripts, cookies, external requests and offline reload on the intended hosting origin before changing the public site. Local tests cannot verify a hosting provider.
4. Keep the [security review and release checks](../PRODUCT.md#phase-3-release-checks) open until there is independent evidence for each.
