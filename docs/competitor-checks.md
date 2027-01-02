# Competitive checks for each release

Snapshot taken 2 January 2027. These are vendor descriptions. No competitor was installed, timed or independently audited in this comparison. Absence of an advertised feature is never evidence that it is missing. Keep the regional [traffic sample](market-entry.md) separate from workflow comparisons.

| Reference | What the vendor documents | What to compare on the same file |
| --- | --- | --- |
| [Acrobat Pro](https://helpx.adobe.com/acrobat/desktop/protect-documents/redact-pdfs/redact.html) | Redaction with an option to remove hidden information | Can the reviewer distinguish a warning, metadata removal and permanent redaction? Nubo lacks secure redaction. |
| [Foxit](https://www.foxit.com/pdf-editor/) | Editing, OCR and Smart Redact | Reflow, text quality on scans and whether private data remains after an export. |
| [PDF24 Creator](https://tools.pdf24.org/en/creator) | Free offline Windows suite | Installation rights, first use offline and switching between review tools. |
| [iLovePDF Desktop](https://www.ilovepdf.com/desktop) and [Smallpdf](https://smallpdf.com/pricing) | iLovePDF promotes offline desktop tools. Smallpdf lists OCR and text editing in paid offerings. | Compare the actual free and paid journeys separately. Record account, install and network requirements per operation. |
| [Stirling PDF](https://www.stirling.com/) | Local processing and self-hosted workflows | Compare one-person review and managed team deployment separately. |
| [BentoPDF](https://www.bentopdf.com/) | Browser processing, OCR, signature checks and RFC 3161 timestamps. Its [signing page](https://www.bentopdf.com/digital-sign-pdf) lists PKCS#12 and possible issuer retrieval. | Closest browser alternative. Compare signing while disconnected, keeping form positions, identifying changes across revisions and seeing exactly what needs a network. Test before claiming a difference. |
| [DocuSeal](https://www.docuseal.com/) | Open source signing with self-hosted workflows | Track what users need from invitations and evidence. Nubo requires the user to pass along each PDF. |
| [Assinador Serpro](https://artefatos-assinador.serpro.gov.br/) | Free signing with ICP-Brasil certificates | Use as the Brazilian signing reference. Check how a prepared file and annotations survive a handoff. Do not use production credentials in this comparison. |

## Product hypotheses

**A private review that explains what remains in the copy.** The preview reports seven kinds of PDF structures without extracting names into a second report. Clear the document properties, run the review again and see which categories remain. A reviewer can check a signed file without unlocking edits. Compare how often people notice a remaining attachment, comment or form. The check is deliberately limited. It cannot certify that the file is safe to share.

**Offline collaboration with evidence at each step.** Pass a supported request between two people, preserve the earlier revision exactly and inspect each signature in order. A recipient should be able to explain why an intact file may still have an unknown issuer. Measure confusion about signing authority and the number of handoffs needing another tool.

**Predictable use on restricted devices.** Test the whole workflow after the first offline cache installation. Count unexpected connections, setup time, first-page time, failures on smaller screens and the size of the downloaded application. Browser-only, local and open source are already common among the alternatives.

## Repeatable comparison

Run this before each release candidate and when a competitor changes relevant functionality. Refresh market data quarterly using comparable months. Keep prior rows when recording new measurements.

1. Use newly generated fictional files. Include a ten-page contract with a private comment, form, attachment and metadata, a mixed scan, and a two-field request. Never send an actual client file or private key to a vendor. Skip external-service steps without authorization.
2. Record product, exact version or web date, plan, OS, browser, locale and whether the cache was installed. Start each tool from the same state. Test the connected and offline journeys separately.
3. Find a clause, annotate it, identify nonvisible items, clear properties where supported, reopen and recheck. Confirm important content and previously signed bytes with an independent reader. For the signing test use only disposable identities and test roots.
4. Repeat three times on the same hardware. Record the median and the failures. Distinguish blocked, unsupported, untested and completed. A refusal is different from an export that silently loses information.
5. Record the strongest competing workflow, one Nubo improvement and the regression test that should accompany it. Link the evidence to the release checklist. Do not claim global superiority from one device or test.

| Date | Tool, build and plan | Environment | Task and fixture | Offline result | Time and failures | Unexpected transfers | Integrity and remaining data | Decision |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Pending | Nubo and BentoPDF | Same browser | Review and recheck | Untested head to head | — | — | — | Compare first |
| Pending | Nubo and Acrobat Pro | Same device | Review a marked contract | Untested head to head | — | — | — | Check for overconfidence |
| Pending | Nubo and Serpro | Approved lab only | Exchange a prepared request | Untested head to head | — | — | — | Check interoperability |
