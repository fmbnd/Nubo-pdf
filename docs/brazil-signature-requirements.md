# Brazilian PDF signatures — requirements for specialist review

**Draft for 0.5.0-dev.2. No qualified signing profile is enabled.** This record separates research from implementation. Use fictional documents and disposable certificates. No document was submitted to VALIDAR. The preview produces the existing detached CMS format and reports revision integrity only.

## Evidence and gaps

- The [ITI index](https://www.gov.br/iti/pt-br/assuntos/legislacao/instrucoes-normativas) lists IN 43/2026 and IN 44/2026 for DOC-ICP-15.02 and DOC-ICP-15.03. ITI describes the [consolidation](https://www.gov.br/iti/pt-br/assuntos/noticias/indice-de-noticias/iti-publica-instrucoes-normativas-que-consolidam-documentos-tecnicos-da-icp-brasil). Both [IN 43](https://repositorio.iti.gov.br/instrucoes-normativas/IN2026_43_DOC-ICP-15.02.htm) and [IN 44](https://repositorio.iti.gov.br/instrucoes-normativas/IN2026_44_DOC-ICP-15.03.htm) returned HTTP 503 during review. Obtain the applicable full texts and annexes before approving any profile.
- [Historical DOC-ICP-04 v8.1, §7.1.2.7(f)](https://www.gov.br/iti/pt-br/assuntos/legislacao/resolucoes/resolucoes-old/resolucao179_doc-icp-04_compilada.pdf) describes digitalSignature with noncritical client authentication and/or email protection. This informs a limited compatibility test. The [resolution index](https://www.gov.br/iti/pt-br/assuntos/legislacao/resolucoes) lists later changes including Resolutions 211, 215 and 221. Check the current consolidated text, certificate policy and issuer practice statement for each intended use. No A1 retirement date or current permission is inferred here.
- Read [RFC 5280 §4.2.1.12](https://www.rfc-editor.org/rfc/rfc5280.html#section-4.2.1.12) alongside [RFC 9336](https://www.rfc-editor.org/rfc/rfc9336.html). An extended key purpose alone cannot establish issuer authorization, Brazilian origin or qualification. Review risks of using the same key for different protocols. The [preview rules](digital-signatures.md#certificate-purpose-rules) are for synthetic interoperability tests.
- The [VALIDAR FAQ](https://validar.iti.gov.br/duvidas.html) describes an indeterminate result when neither FieldMDP nor DocMDP specifies permitted modifications. The current output lacks both. The actual result for our files remains unknown. ITI has [discontinued the PAdES plug-in](https://www.gov.br/iti/pt-br/centrais-de-conteudo/aplicativos/plugin-pades/plugin-pades). Plan for independent readers without that plug-in.

## Public policy artifacts inspected

The [ITI repository](https://www.gov.br/iti/pt-br/assuntos/repositorio/artefatos-de-assinatura-digital) publishes [policy lists](https://www.gov.br/iti/pt-br/assuntos/repositorio/lista-de-politicas-de-assinatura), [basic reference](https://www.gov.br/iti/pt-br/assuntos/repositorio/assinatura-digital-com-referencia-basica-ad-rb) and [time reference](https://www.gov.br/iti/pt-br/assuntos/repositorio/assinatura-digital-com-referencia-de-tempo-ad-rt) policies. The following DER files matched their published SHA-256 values at review. The list contained both identifiers. These are observations of specific bytes. A matching file checksum does not authenticate a policy, validate the signed list, or select the correct version for a transaction.

| Artifact | Policy OID | Observed SHA-256 of the file |
| --- | --- | --- |
| [LPA PAdES](https://politicas.icpbrasil.gov.br/LPA_PAdES.der) | List, subject to updates | `ba303ed71765aca6da8742aa5e0c88fdf23d3a926faa3043f42b17647c0f0b16` |
| [AD-RB v1.3](https://politicas.icpbrasil.gov.br/PA_PAdES_AD_RB_v1_3.der) | `2.16.76.1.7.1.11.1.3` | `23da544aef71f7a75dc85fa6e17a83875741e4baef41ec178258a5c86ace54dd` |
| [AD-RT v1.3](https://politicas.icpbrasil.gov.br/PA_PAdES_AD_RT_v1_3.der) | `2.16.76.1.7.1.12.1.3` | `92a972e7c292bb884e98e650773d9e9876994effb43eb36199b06bf2864a677c` |

Both policy files contain `PBAD_PAdES`, `PBAD.PAdES`, `contentType`, `messageDigest`, `signingCertificateV2` and `sigPolicyId`. AD-RT also contains `timeStampToken`. Verify the exact PDF dictionary, CMS requirements, policy hash procedure, time evidence and algorithms against the active authenticated list and current rules. Never substitute a downloaded file checksum for the prescribed policy hash.

## Proposed design, subject to review

1. **Keep formats separate.** Preserve the experimental `Adobe.PPKLite` / `ETSI.CAdES.detached` workflow. Prototype AD-RB on a separate, disabled path first. Add AD-RT for trusted time. Never silently downgrade a selected policy or relabel a generic signature.
2. **Define what each signer permits.** Prepare all fields before signing. Evaluate first-signature certification with DocMDP permission 2 for form filling and signing when permitted. Test FieldMDP locking of completed fields while leaving only the intended pending fields available. Permission 2 alone permits more than signing. Continue to check every incremental revision and deny ordinary edits. Do not retrofit permissions on a signed file. Keep these files read-only until transform handling is independently verified.
3. **Verify trust independently.** Use maintained path validation with authenticated ICP-Brasil roots, issuer constraints, effective dates, certificate policy, intended purpose and fresh CRL or OCSP evidence. An included root grants no trust. Report integrity, identity, authority, time and status separately. Missing, stale or unreachable evidence must prevent a qualified result.
4. **Prefer local hardware.** Prototype a narrowly scoped, signed native adapter for a test token or card via platform key stores or PKCS#11. Keep keys on the device, require explicit confirmation per operation and bind that confirmation to the reviewed file and field. Do not export a token key to PKCS#12. Evaluate remote providers separately only if requested.
5. **Preserve privacy.** Default to offline. Before any network step show the provider, purpose and transmitted information. Require separate opt-in for status requests, remote signing or an accredited [RFC 3161](https://www.rfc-editor.org/rfc/rfc3161) timestamp. Verify timestamp imprint, policy, certificate and status. Keep the PDF local. Plan evidence retention and renewal separately. No public ledger is needed.

## Approval record required before use

| Reviewer or test | Evidence required | State |
| --- | --- | --- |
| Brazilian PKI specialist and legal reviewer | Versioned clauses, transition rules, relevant transaction, policy and permitted key uses | Pending |
| Issuer and relying party | Supported devices, certificate policies, revocation source, timestamp provider and retention requirements | Pending |
| Independent implementer | Interoperability matrix with synthetic test roots, one and multiple signers, permission changes, expired and revoked fixtures, offline failures and trusted time | Pending |
| Authorized validator pilot | Explicit approval for a designated test environment, disposable examples, expected trust status, actual validation report and version. Public services may reject test roots. | Pending |
| Privacy and security reviewers | Adapter and update integrity, consent boundaries, data flows and independent review of the resulting implementation | Pending |

An approval must identify the reviewer, scope, date and evidence. No test here establishes a legal effect. Never upload a private key, PKCS#12 file, password or real contract for this work.
