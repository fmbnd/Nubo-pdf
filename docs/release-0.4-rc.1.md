# Nubo PDF 0.4.0-rc.1

This candidate is for local evaluation on the `phase-3` branch. The public site remains on 0.3. Keep original files and use fictional data. No independent security audit has been completed.

## What to try

- Add an editable note or highlight. Open **Annotations**, update the mark, export and reopen. Escape should return focus to the control that opened the dialog. Check **Tools**, **Protect** and **Reader settings** as well.
- Extract, delete and move pages with bookmarks, inherited page settings and nonstandard labels. Inspect the resulting file for resources used only on omitted pages. Extraction and deletion now trim unused patterns, property lists, shadings and graphics states in addition to images and forms.
- Check the privacy messages before sharing. **Clear properties** preserves comments and dates. Earlier downloads, drafts and shared assets can still contain information. Page selection cannot securely redact an identifier.
- Check the [protection options](../PROTECTION.md) and read-only behavior for signature indicators. Nubo does not validate signature authenticity.

## Evidence and remaining checks

The candidate uses the same editor code as [the tested development build](https://github.com/fmbnd/Nubo-pdf/commit/13a3bdef0773d94d1bde10ef623b1f3eeb2abfce). Its [six CI jobs](https://github.com/fmbnd/Nubo-pdf/actions/runs/51431708614) passed on Linux, Windows and Intel macOS, including Firefox and WebKit checks on Linux. Check the [workflow for the exact candidate commit](https://github.com/fmbnd/Nubo-pdf/actions/workflows/test.yml?query=branch%3Aphase-3) separately.

1. Follow the [local review guide](phase-3-review.md) with Node.js 24. Record the commit, browser, host and operating system. Repeat the [public PDF checks](generator-checks.md). Tagged documents lose their accessibility structure on extraction and deletion. Some InDesign files changed extracted spaces and hyphens. PDF/A compliance and document output profiles are lost on extraction.
2. Complete the [desktop annotation and print check](annotation-review.md) in Acrobat Reader and Apple Preview. Record any change to comments, accented letters, print placement and editability after saving.
3. Check accessibility with keyboard navigation and a screen reader. Test on Safari and Apple hardware. Verify hosting headers, scripts, storage and offline behavior before changing the public site. Track the remaining [security and release checks](../PRODUCT.md#phase-3-release-checks).

**Stable release decision pending.** Keep testing separate from public deployment. Report security concerns through [private channels](../SECURITY.md).
