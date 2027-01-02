# Nubo PDF market entry

Decision record for 2 January 2027. Start reader pilots in Brazil, the US and India. Measure Indonesia and Spanish-speaking demand next. Keep certificate work on a separate track. A pilot means a supervised test with fictional documents, not a public release or a compliance claim.

## What the evidence supports

The table transcribes the five countries shown on each Semrush domain page for **November 2026**, all devices, checked on 2 January 2027. The figures estimate visits in millions. A dash means the country was outside the published five. Visits include repeat traffic and other products on those domains. They do not count unique people, paid seats or installed readers.

| Country | [iLovePDF](https://www.semrush.com/website/ilovepdf.com/overview/) | [Smallpdf](https://www.semrush.com/website/smallpdf.com/overview/) | [PDF24](https://www.semrush.com/website/pdf24.org/overview/) | [Foxit](https://www.semrush.com/website/foxit.com/overview/) |
| --- | ---: | ---: | ---: | ---: |
| India | 49.68 | 8.84 | 2.04 | 0.180 |
| United States | 29.02 | 5.26 | 2.37 | 1.47 |
| Brazil | 23.40 | 1.90 | 1.73 | 0.226 |
| Indonesia | 18.15 | 3.07 | 0.753 | — |
| Mexico | 11.97 | — | — | — |
| Vietnam | — | 3.06 | — | 0.105 |
| Germany | — | — | 2.81 | — |
| Singapore | — | — | — | 0.092 |

India, the US and Brazil recur across all four sites. Indonesia appears in three. The largest domain dominates any sum. Adobe's corporate domain includes many unrelated products, so it is excluded from traffic comparisons. A one-month sample underrepresents local-language services, native apps and enterprise licensing.

**Cross-check.** For the same month Similarweb lists India, Brazil, Indonesia, Colombia and Mexico for [iLovePDF](https://www.similarweb.com/website/ilovepdf.com/) and India, Indonesia, Russia, Vietnam and the US for [Smallpdf](https://www.similarweb.com/website/smallpdf.com/). The US drops out of the first five for iLovePDF and Brazil for Smallpdf. Keep vendors separate. Recheck three monthly snapshots before buying traffic or making a long-term distribution commitment.

**Scale.** 2024 is the recent common year with broad coverage. The World Bank APIs returned internet-use data for 181 of 217 non-aggregate economies in 2024 and only 46 in 2025. In 2024, 179 also had GDP and population. Multiply [population](https://api.worldbank.org/v2/country/all/indicator/SP.POP.TOTL?date=2024&format=json&per_page=400) by [internet use](https://api.worldbank.org/v2/country/all/indicator/IT.NET.USER.ZS?date=2024&format=json&per_page=400) divided by 100. Divide [GDP in current USD](https://api.worldbank.org/v2/country/all/indicator/NY.GDP.MKTP.CD?date=2024&format=json&per_page=400) by population for economic context only. Exclude aggregates using the [economy directory](https://api.worldbank.org/v2/country?format=json&per_page=400). GDP per resident cannot predict willingness to pay.

## Proposed rollout

| Pilot | Estimated internet users in 2024 | Initial audience and language | What could change the decision |
| --- | ---: | --- | --- |
| Brazil | 179m | Portuguese-speaking legal and accounting teams reviewing confidential files. Start with Brazilian Portuguese and locally processed OCR. | Compare review plus independent signing with the existing Serpro workflow. Check whether anyone would pay for managed deployment or support. |
| US | 322m | Small practices working on restricted networks. Test English review and export, including keyboard and screen reader use. | If purchasing depends on centrally managed installs, prioritize signed distribution over new tools. |
| India | 942m | Test English with English-speaking education and professional groups. Include modest devices and unreliable connections. | Ask which scripts users need in documents and UI separately. Test Devanagari shaping, fonts and OCR before promising Hindi support. English tests cannot represent the whole country. |
| Indonesia | 206m | Indonesian reader pilot on low-memory phones and shared computers. | Measure initial download, OCR cancellation and task success before broadening the translation. |
| Mexico and Colombia, then Spain | 109m, 42m, 47m | Start with shared Spanish reader terminology. Recruit country-specific reviewers. | Validate Mexican and Colombian terms separately. Spain offers a separate EU interoperability pilot. Spanish OCR is still missing. |
| Germany | 78m | Test a privacy-focused deployment against PDF24 Creator with German-speaking teams. | Prioritize German if local administrators request a managed alternative. Verify the business case before adding a signing provider. |

China leads this connectivity estimate (1,296m). Japan has 106m. Neither appeared in the sampled top-five lists. Validate local channels, document fonts, input methods and compliance with local partners before investing. Vietnam merits a localized study given two appearances. Canada, the UK and Australia can test the English reader separately. Do not extend US legal assumptions to them. Portugal needs its own language review and belongs on the EU track.

## Regional evidence required for signatures

Treat interface language, software assurance, the signer's certificate and the legal effect of an act as separate decisions. Avoid choosing jurisdiction from browser language. The local reader has no certification badge. Make no qualified-signature claim until the exact profile and transaction have been reviewed.

| Region | Sources and next test |
| --- | --- |
| Brazil first | Confirm whether the exact software category and distribution model fall under [ITI software homologation](https://www.gov.br/iti/pt-br/assuntos/homologacao/homologacao-de-sistemas-softwares). ITI describes a laboratory conformity report followed by an ITI application. Request scope, test rules, versions and cost from a recognized lab before budgeting. Follow the [Brazilian requirements draft](brazil-signature-requirements.md) for issuer policies, current texts, permissions, revocation, trusted time, a token and an authorized validator pilot. The [government's signature guidance](https://www.gov.br/governodigital/pt-br/identidade/assinatura-eletronica/saiba-mais-sobre-a-assinatura-eletronica) distinguishes qualified signatures. No lab review has occurred. |
| US | [E-SIGN §7001](https://www.govinfo.gov/content/pkg/USCODE-2023-title15/html/USCODE-2023-title15-chap96-subchapI-sec7001.htm) addresses electronic form, consumer consent and record retention. Review exceptions, state law and the actual document with counsel. Test evidence of intent, access to the final copy and an accurate reproducible record. A local checkbox alone does not provide this evidence. |
| India | The [Controller of Certifying Authorities](https://cca.gov.in/eSign.html) describes eSign through providers, authentication, consent and online digest submission. Test an approved provider sandbox only after explicit permission. A provider flow would require connectivity. Preserve a completely separate offline review path. |
| Indonesia | Start with the [government PSrE directory](https://tte.komdigi.go.id/) and [PP 71/2019](https://peraturan.bpk.go.id/Details/122030/pp-no-71-tahun-2019). Confirm current implementing rules and provider recognition with local counsel. Treat certificate support as unresolved until local issuer and recipient tests are available. |
| Mexico | Separate electronic execution from retention. [NOM-151-SCFI-2016](https://dof.gob.mx/nota_detalle.php?codigo=5478024&fecha=30/03/2017) addresses preservation of data messages and digitization. Evaluate a [certification service provider](https://psc.economia.gob.mx/) for applicable preservation evidence. The commercial code text was unavailable in this review. Do not claim universal applicability or SAT support. |
| European Union | Review [eIDAS guidance](https://ec.europa.eu/digital-building-blocks/sites/display/DIGITAL/eSignature+FAQ), the relevant national [trusted list](https://digital-strategy.ec.europa.eu/en/policies/eu-trusted-lists) and the intended relying party. Evaluate a qualified trust service provider and qualified signature creation device for QES. Test PAdES, time evidence and revocation offline with [DSS](https://ec.europa.eu/digital-building-blocks/DSS/webapp-demo/doc/dss-documentation.html), then local workflows such as [AutoFirma](https://firmaelectronica.gob.es/descargas) in Spain. A generic PAdES export does not establish a QES. |

Confirm current legal texts and local privacy, accessibility, consumer and procurement requirements before each launch. The legal review is preliminary. Full Brazilian instructions, the Mexican commercial code and some implementing texts were inaccessible. No credentials, documents or hashes were submitted to a validator. No certificate, approval, lab quote or legal opinion has been obtained.

## Decision rule for the next release

Recruit five independent participants per first-wave country for a directional study, with informed consent and synthetic documents only. Alternate Nubo and each participant's usual tool. Ask them to find a clause, add a note, identify a hidden attachment, export and reopen the file offline. Record completion without help, errors, time, device and whether they confuse a mark, revision integrity and verified identity. Publish aggregate counts only. Keep production free of behavioral tracking.

A proposed threshold for expanding a pilot is four of five completions per market, no data loss, no unexpected transmission and no participant mistaking the review for secure redaction. Stop and fix ambiguous trust or export messages even with high completion. This sample guides iteration, not market sizing. Interview buyers separately about paid support, deployment costs and procurement requirements. Compare fresh evidence against the [competitor test plan](competitor-checks.md) before each candidate.
