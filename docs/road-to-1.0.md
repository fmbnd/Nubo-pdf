# Road to 1.0

Proposal for a stable, local reader and editor. Public release and regulated signing are separate decisions. A stable reader can ship with experimental certificate signing excluded. Keep the existing public build unchanged until its replacement passes release checks. Never infer certificate qualification from language, country or a successful integrity check.

| Milestone | Deliverable | Exit evidence |
| --- | --- | --- |
| 0.5 development | Review before sharing, language selection, standard markup and experimental signing | Tested language changes, offline checks, editable markup, protected files and mixed revisions on the exact commit. Record limitations. |
| 0.6 | Finish Brazilian Portuguese and English workflows, including warnings, help and examples. Complete Spanish and Indonesian reader pilots. | Native reviewers check consent, currency, dates, plural forms, accessible names and instructions. Run the [market study](market-entry.md) and a [competitor comparison](competitor-checks.md). Verify the public host, content policy, caches and rollback. |
| 0.7 | Safer sharing, accessibility and document fidelity | Keyboard highlighting and screen reader sessions. Reopen and print in Acrobat Reader and Preview. Recheck tagged files, attachments and large scans. Ship permanent redaction only after independent recovery and visual tests pass. Otherwise keep it unavailable. |
| 0.8 | Desktop packaging and a separate signing lab | Signed installation and update pilots on Windows, macOS and Linux. Rehearse rollback. In the lab, use synthetic roots to test issuer paths, revocation, time and permissions. Evaluate local tokens. Review the [Brazil profile](brazil-signature-requirements.md) with specialists before implementation. |
| 0.9 | Candidate hardening | Independent security and accessibility reviews. Test on real phones, low-memory devices and supported desktop readers. Repeat public fixture checks and market comparisons. Document blockers, contact path, support and recovery. |
| 1.0 | Stable local review, editing and distribution | CI passes on the exact release commit. No unresolved critical integrity, privacy or data loss findings. Publish tested platforms, supported languages, known limits, signed artifacts, update verification, reproducible build instructions and a tested rollback. Exclude any feature that fails its own release criteria. |

## What the development build covers

The reader, search, keyboard annotations, settings, tool chooser, document property cleanup and pre-sharing review use built-in English, Brazilian Portuguese, Spanish and Indonesian text. The primary browser language selects the initial reader language. An explicit change is stored locally when possible. The home page, guide PDF, specialized tools, protection, signing and some errors remain in English. Reading an existing document never translates its content. OCR remains English and Portuguese only. The project needs native-language and assistive-technology reviews before promoting a complete translation.

**Before sharing** checks the current working copy on demand in a disposable worker. It looks for PDF dictionaries indicating properties or XMP, comments, attachments, form fields, signature indicators, optional content or hidden annotations, and links or actions. The report contains category flags only. It does not open links, extract values, rewrite the PDF, save a report or send a file. Password-protected files are skipped. Parsing errors and timeouts show an unavailable result. Run it again after editing. Undo history and local drafts may still contain old data.

Indicators can be incomplete or conservative, including orphaned objects or empty fields. Page text, pixels, identifiers, all earlier revisions and external copies are outside its scope. **Clear properties** removes document Info and catalog XMP only. A clear review cannot establish secure redaction, identity, legal validity or permission to share.

Run `npm run build` then `node test-locales.mjs chromium` with the corresponding Playwright browser installed. Use `firefox` or `webkit` for the other engines. The test uses synthetic indicators, checks the working copy after cleanup and undo, changes language without replacing the file and reloads offline. Keep the existing editing, protection, large document and signing tests in the release review.
