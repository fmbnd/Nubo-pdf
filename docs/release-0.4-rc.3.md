# Nubo PDF 0.4.0-rc.3

This candidate is for local testing on `phase-3`. The public site remains on 0.3. Keep originals and use non-confidential examples.

## Changes since RC.2

- Opening a PDF now uses the same signature and stream length checks as editing. If Nubo cannot verify a stream length, **Invalid stream length · Read only** appears immediately. You can still read the document and use **Save copy**. To edit, get a fresh export from the original application.
- The shared browser tests check the read-only controls, keyboard shortcuts, drafts and byte-for-byte saving. They also open a valid file with an indirect length and a trailing line break to check that editing remains available.
- The macOS job exercises importing, editing, exporting and reopening an annotated sample in desktop Safari. It also checks the export with pypdf and Apple PDFKit. The [manual test record](annotation-review.md) tracks the desktop applications and printing separately.
- The [hosting check](../scripts/check-host.mjs) compares HTML, response headers, scripts and the offline cache with the local build. The Linux job runs it on localhost. The [review guide](phase-3-review.md#check-a-hosting-origin) explains how to check a deployment.

## Local results

In Chromium on Linux, [issue-848.pdf](https://github.com/jsvine/pdfplumber/blob/af4c1b149d736e876197c345a6b0378d17b3d189/tests/pdfs/issue-848.pdf) opened read-only and **Save copy** preserved all 71,805 bytes. All 69 inputs in the [RC.2 comparison](release-0.4-rc.2.md#local-comparison) still passed the opening checks. This count covers document access only.

The local preview passed the hosting check. The existing 0.3 site reopened the guide offline, but the editor response lacked a Content-Security-Policy header and the host sent a Set-Cookie header. Differences between the published files and a newer build are expected. Repeat the check on the exact candidate at the intended origin.

## Before a stable release

1. Check [CI on the exact candidate](https://github.com/fmbnd/Nubo-pdf/actions/workflows/test.yml?query=branch%3Aphase-3), including the Safari and PDFKit step.
2. Complete the [Acrobat Reader and Apple Preview checks](annotation-review.md) with the edited file, including a paper print with markups enabled.
3. Verify the actual hosting origin and test with a screen reader. Follow the [Phase 3 release checks](../PRODUCT.md#phase-3-release-checks), including independent security review.

Nubo detects signature indicators without validating signatures. Page selection can remove accessibility tags and change extracted text. It cannot provide secure redaction. This candidate has no independent security audit.
