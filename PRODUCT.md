# Nubo PDF product priorities

Our first goal is to help people review contracts, study materials, and forms across operating systems. A reviewer should be able to find a passage, mark it, add a note, and return a copy that preserves the layout, all without signing up.

The [README](README.md) lists what works today. The proposals below include both existing features to protect and work still to do. The linked sources describe product capabilities and restrictions. We still need user research to learn how often people encounter each problem.

## Launch decisions

Use the [road to 1.0](docs/road-to-1.0.md) for milestones and release criteria. The [market entry study](docs/market-entry.md) proposes initial reader pilots in Brazil, the United States and India. Repeat the [competitor checks](docs/competitor-checks.md) before each release candidate. Keep trust services and jurisdiction-specific approval separate from the reader release.

## Release roadmap

| Phase | Scope | Status |
| --- | --- | --- |
| 1 · 0.2 | Select and copy text, find passages, highlight selected ranges, scroll continuously, switch themes, use keyboard shortcuts, recover opted-in drafts and reopen the reader offline | Implemented in the web prototype. See the [usage and limits](README.md). |
| 2 · 0.3 | Original text and image editing, forms, handwritten signatures, page assembly, compression and OCR | Released in the [0.3 web app](docs/release-0.3.md). |
| 3 · 0.4 | Password and hybrid protection, metadata cleanup, secure redaction, signature verification, key management and an independent security review | In progress. The [preview](docs/phase-3-review.md) includes password and recipient-key exports, limited property cleanup, read-only handling of signature indicators and removal of orphaned objects during deletion and extraction. Tagged documents lose their structure during these operations. |
| 4 · 1.0 | Desktop distribution, verified updates, localization and launch. Investigate [blockchain concepts, post-quantum signatures and a separate cryptocurrency feasibility study](docs/phase-4-security.md). | Planned. Security research is exploratory. |

## Signature development preview

[Signature requests and certificate signing](docs/digital-signatures.md) are an isolated 0.5 experiment. Keep visual marks, certificate signatures and trust decisions distinct. Prioritize issuer interoperability, accessible signing, independent validation and trusted time evidence. Evaluate a separate optional proof of existence only if users need it.

## Phase 3 release checks

- Run the [review checklist](docs/phase-3-review.md) and independent format checks. Include LibPDF 0.5.4, the PDFium reader, Web Crypto integration, Unicode password handling and export failure paths in an independent security review.
- Confirm the final host serves the intended application, headers and scripts. Inspect cookies and requests separately from local document processing. Prefer a dedicated origin without injected scripts.
- Check the reader, forms, signed documents, offline mode and exports with real-world, non-confidential fixtures, assistive technology and additional browsers. Expand the Firefox and WebKit editing checks to cover the remaining reading and offline workflows. Test Safari on Apple devices.
- Treat signature validation and secure redaction as separate projects with independent acceptance tests. Page deletion, metadata cleanup and visual overlays cannot substitute for redaction.

## Page integrity and private sharing

For page organization, pdf-lib owns page structure, links, resources and serialization. Nubo reopens selections for structural checks. Independent tests use MuPDF for rendering, pypdf for object inspection and qpdf for syntax. PDF.js handles browser display, PDFium handles supported content changes and verifies password exports, and LibPDF writes password-protected files.

Repeat the [public sample checks](docs/generator-checks.md) on the release candidate. Word, Quartz and HP scanner output matched in the development run. Tagged InDesign documents showed text extraction changes after tag loss. Review copying and search in the affected files. Check missing fonts, page boundaries, rotation, annotations, labels, image masks and hidden layers. A refused operation must leave the current document intact. The preview supports keyboard placement and standard notes and highlights. Open, edit, save and print the annotations in Acrobat Reader and Apple Preview. Reopen the result in Nubo and test assistive technology. Broader font coverage, complete translations and the remaining cross-browser reading tests are next.

**Share safely.** The 0.5 preview includes a read-only inspection step. The following export workflow remains proposed. Create a separate copy for external review. Let the user select text and image regions for permanent removal, inspect metadata, attachments, layers and comments, then review a summary of proposed changes before export. Preserve the original and keep all processing local.

- Rebuild affected content and remove obsolete resources. Preserve accessibility where possible and disclose any losses before export.
- Reopen the actual output with an independent reader. Compare unaffected regions, inspect objects and images, and check for the selected text and hidden content.
- Report each check as passed, failed or unavailable. Include counts only for checks that ran. Block verified export when required checks fail or cannot run. Keep the report free of private search terms.
- Require independent review on representative files before advertising secure redaction. Page selection alone cannot provide this guarantee.

## Phase 2 validation and follow-up

The [0.3 release notes](docs/release-0.3.md) report the tested scope. Continue checking the following with synthetic or openly licensed files as the collection grows.

- Compare replacements in PDF.js and another viewer. Check accents, embedded fonts, rotated pages, unchanged neighboring text and rejected edits. Verify that moving or replacing a repeated image changes only the selected occurrence. See the [editing checks](docs/editing-quality.md).
- Review filled forms in a second reader. Confirm that unsupported forms retain their data. Compare the preview and export for signatures at multiple zoom levels and page rotations.
- Check merged and extracted copies for missing links, bookmarks, fields and page labels. Document any losses before the user commits changes.
- Measure Portuguese and English OCR accuracy against a transcript, including names, currency values and dates. Verify that the optional searchable layer matches the scan and that users understand who can extract it.
- Test memory use and cancellation on large files. Confirm that all tools work after an offline reload and that personal documents stay outside the application cache.

## P0 · Protect work and remove barriers to review

| Problem | Proposed approach | How to verify |
| --- | --- | --- |
| [Acrobat](https://www.adobe.com/acrobat/pricing.html) divides features across plans. Occasional users may hesitate to subscribe. | Keep reading, annotation, page management, and export free and available without an account. | Complete the review in a fresh browser profile without signing in. Check the export for watermarks. |
| [Acrobat desktop](https://helpx.adobe.com/acrobat/system-requirements.html) and [SumatraPDF](https://www.sumatrapdfreader.org/free-pdf-reader) have different platform requirements. People who switch systems may need multiple tools. | Maintain one web app with the same tests on Windows, macOS, and Linux. Evaluate an installable web app later. | Export the same sample on all three systems and compare page count, text, and note positions. |
| People may expect a text tool to replace the original text. [Apple Preview](https://support.apple.com/guide/preview/annotate-a-pdf-prvw11580/mac) distinguishes annotations from content edits. | Use **Add note** for placing text. Use **Tools → Edit text** to replace a compatible text object. | Ask five participants what will happen before they place a note. Record how many expect the original text to remain. |
| [Digital signatures](https://helpx.adobe.com/acrobat/kb/edit-signed-PDF.html) may limit edits. Saving changes can invalidate them. | Detect signatures before editing, open signed files in read-only mode, and suggest requesting an unsigned original. | Test signed and unsigned files. Block edits to signed copies without claiming to verify signature validity. |
| Without a draft, closing a tab can discard edits. | Keep the unexported indicator, exit warning and per-document draft controls. | Close the tab after adding two notes. Verify that a saved draft can be restored and permanently discarded. |
| Image-only scans lack searchable text. | Retain PDF.js selection, keyboard navigation, accent-insensitive search and range highlighting for text PDFs. Use **Recognize text** to add a searchable layer or export a transcript. | Find “daylight” in the sample, copy a sentence, and highlight two lines at 150% zoom. Test “café” in an accented sample and check the export in another reader. |
| Some teams may prohibit sending files to external services. | Keep processing on the device and retain offline use after the app assets finish caching. | Disable the network, reopen the app, then open, edit, and export a local file. Check that no document data leaves the device. |

## P1 · Speed up frequent tasks

| Problem | Proposed approach | How to verify |
| --- | --- | --- |
| The [PDF.js FAQ](https://github.com/mozilla/pdf.js/wiki/Frequently-Asked-Questions) explains the memory cost of rendering many pages. Our undo history also stores full copies. | Render visible pages, cap the cache, and store editing operations in the history. | Measure time to first page and memory use for 10, 100, and 500 pages. Compare memory before and after 15 edits. |
| Scanned pages without a text layer cannot be searched. | Offer on-device optical character recognition (OCR) with Portuguese language support and side-by-side review. | Compare the extracted text with a verified transcript. Include accents, dates, and amounts. |
| Notes may shift when other readers display rotated pages. | Use PDF coordinates and appearance streams for standard annotations. Evaluate an optional flattened export for print workflows. | Compare note positions in Acrobat Reader, Preview, and Firefox at 0°, 90°, 180°, and 270°. |

## P2 · Support specialized editing

| Problem | Proposed approach | How to verify |
| --- | --- | --- |
| Replacing original text can change fonts and line breaks. | Detect available fonts, preview the result, and warn if the new text does not fit. | Edit one paragraph in a two-column PDF and verify that the rest of the page stays unchanged. |
| Drawing a rectangle over an ID number can leave it recoverable. | Build a dedicated redaction tool that permanently removes selected content and checks for hidden copies. | Use fictional identifiers. Before release, inspect text, images, metadata, and earlier revisions with an independent tool. |

## First usability study

Invite five people to review a fictional ten-page contract in both Nubo PDF and their usual reader. Alternate which reader they try first. Ask them to find a clause, highlight two lines, add a note, and export a copy.

Record the operating system and software versions, time spent, errors, and requests for help. Reopen each copy and compare the layout and annotations. Publish aggregate results and revisit the priorities. This small study can guide early decisions. It cannot establish how common each problem is across the market.
