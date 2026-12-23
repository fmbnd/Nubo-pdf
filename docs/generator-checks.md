# Page checks on public PDFs

These six inputs are public sample files from other projects. The links pin the revision used for each check. The producer and creator fields identify the software recorded in the files. These tests use the original sample bytes without running the authoring applications or operating a scanner. No third-party PDFs are bundled with Nubo.

| Sample | Recorded source | Pages | Actions | Result |
| --- | --- | ---: | ---: | --- |
| [Sydney contract disclosure](https://github.com/tabulapdf/tabula-java/blob/2cdf3b4fd3f7e921dca8cc6814cdd9316be40f0f/src/test/resources/technology/tabula/sydney_disclosure_contract.pdf) | Microsoft Word 2010 | 2 | 3 | Exact |
| [Pages sample](https://github.com/jsvine/pdfplumber/blob/af4c1b149d736e876197c345a6b0378d17b3d189/tests/pdfs/test-punkt.pdf) | Pages, macOS 10.15.7 Quartz PDFContext | 4 | 3 | Exact |
| [HL1396](https://github.com/pdfcpu/pdfcpu/blob/1dec08151d3f10c9eeba66376507e154e8de8a3d/testdata/HL1396.pdf) | HP PrecisionScan Pro, HP ScanJet | 18 | 3 | Exact |
| [Continuous integration report](https://github.com/pdfcpu/pdfcpu/blob/1dec08151d3f10c9eeba66376507e154e8de8a3d/testdata/RA_CI.pdf) | InDesign CC 2015, Adobe PDF Library 15 | 10 | 3 | Text changes after tag removal |
| [Adobe supplement](https://github.com/pdfcpu/pdfcpu/blob/1dec08151d3f10c9eeba66376507e154e8de8a3d/testdata/adobe_supplement_iso32000_1.pdf) | InDesign CS4, Adobe PDF Library 9 | 8 | 3 | Text changes after tag removal |
| [Statistical table](https://github.com/tabulapdf/tabula-java/blob/2cdf3b4fd3f7e921dca8cc6814cdd9316be40f0f/src/test/resources/technology/tabula/12s0324.pdf) | InDesign CS4, Adobe PDF Library 9 | 1 | 1 | Text changes after tag removal |

## What was compared

The local Linux run used Node.js 24, PyMuPDF 1.26.6 and qpdf. Each action started with the original. Extract kept page 1. Delete removed page 2. Move put page 1 after page 2. The single-page file only supports extraction. All 16 outputs passed qpdf and matched the expected page count, order, page rectangles, rotations and rendered pixels in MuPDF at 72 dpi.

**Exact** means the extracted text also matched on every retained page. For the five InDesign outputs produced by extraction or deletion, the default strict comparison found extra trailing spaces or a soft hyphen replaced by a regular hyphen. MuPDF reported identical glyph traces on the affected pages. Moving pages preserved the text. Search, copying and assistive technology can still be affected by tag loss. Keep the original for accessible reading.

## Repeat on a local file

Install the project and the [independent readers](phase-3-review.md#test-other-pdf-generators). Download a public sample above or use a non-confidential PDF. Run the checks from the repository root. The script writes working copies into a temporary directory and leaves the input intact.

```sh
python3 scripts/check-generator.py sample.pdf
```

A refusal, a qpdf warning or any mismatch fails the default check. For the tagged InDesign samples, inspect each reported change with the optional diagnostic mode.

```sh
python3 scripts/check-generator.py --allow-tag-changes sample.pdf
```

This option reports differences and accepts only trailing spaces or soft hyphen substitutions on tagged sources after extraction or deletion. It requires identical glyph traces on those pages and still compares every pixel. It does not change Nubo's output. Run the strict mode first.

The checks do not establish PDF/A compliance, accessibility, complete removal of confidential data or compatibility with a particular desktop viewer or printer.
