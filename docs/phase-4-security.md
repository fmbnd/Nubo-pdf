# Phase 4 research · Document history and post-quantum signatures

**Status** · Research proposal for 1.0. The 0.2 reader runs locally. It has no ledger, wallet, token, or remote verification service.

## The question

Can two independent reviewers verify that they received the same revision of a contract, know who approved it, and detect a missing revision while keeping the document private?

A candidate deliverable is an optional, detached receipt. The recipient would keep the PDF, the receipt and the information needed to verify it offline. Start with an ordinary signed receipt. Add a shared history only if it solves a demonstrated coordination problem.

## Separate the claims

| Claim | Evidence to investigate | Remaining trust |
| --- | --- | --- |
| The content stays private in transit | Nubo’s existing [protected export](../PROTECTION.md) | The recipient still needs to secure their device and private key. |
| These exact bytes were approved by a particular key | A detached signature over a versioned record | Someone must establish who controls that key. A signature alone cannot prove legal identity or the truth of the document. |
| A revision existed by a particular time | A timestamp issued under a defined trust policy | A local clock or block order alone cannot establish an independent legal timestamp. |
| The recorded history is consistent | Inclusion and consistency proofs against signed checkpoints retained by independent reviewers | A reviewer needs a trusted earlier checkpoint or an independent witness to detect conflicting histories. |

### Compare three designs

1. **Local signed receipts.** Reference the preceding receipt when there is a previous version. Measure the steps required to verify a revision after disconnecting. Document what is unknowable if someone supplies only an older, valid history.
2. **Append-only transparency log.** Model batched commitments, Merkle inclusion proofs and independently witnessed checkpoints. Compare with the local baseline. Study what each operator learns and how reviewers can exchange checkpoints without exposing their documents.
3. **Permissioned distributed ledger.** Simulate several organizations that need to agree on the order of approvals. Specify governance, availability during an outage, dispute resolution, key rotation, and operating costs. Prefer the simpler option if independent operators add no measurable benefit.

Keep inputs synthetic. Never write PDFs, text, filenames, identities, individual document hashes or private keys to a public chain. Even a bare file hash can identify a known document. Evaluate linkability, timestamps, retention, deletion obligations and what information a verifier must retain. Review the privacy design before any networked pilot. Existing reading, editing, protection and export must remain available offline.

## Post-quantum migration

Evaluate maintained implementations of standardized ML-DSA and SLH-DSA for signing receipts and checkpoints. Measure signature size, signing and verification time, peak memory and interoperability across two independent implementations. Record the algorithm, version and key identifier, and plan for key replacement, revocation, archival verification and mixed-version clients. Include the signatures used by any witnesses or ledger operators in the migration plan.

Nubo currently uses hybrid ML-KEM-768 and X25519 in an age envelope for confidentiality. That feature does not identify the author or sign a PDF. Do not reuse encryption keys as signing keys. Require independent review before presenting a security guarantee.

## Experiment and decision

- Use fictional contracts, including repeated files, parallel revisions and a renamed copy. Simulate a missing revision, a superseded key, an unavailable witness and an offline recipient.
- For each design, publish an actor and data-flow diagram, a threat model, a list of observable metadata, reproducible measurements on desktop and mobile, and a comparison with a standard timestamp service.
- Have an independent verifier check the same receipt. Show the user exactly which claims could be verified and which remain unknown.
- Stop at local receipts if the extra infrastructure adds cost or exposure without a concrete benefit. Make any log experiment a separate, opt-in prototype with its own review.

## Separate cryptocurrency feasibility study

A later question is whether independently operated witnesses need an economic incentive. Compare a cooperative, conventional service fees, grants and a token model. Describe who would pay for what, who controls the rules, and how to handle costs, abuse, custody, accessibility, consumer protection and jurisdiction-specific obligations.

The first deliverable is a written feasibility decision. A token would require a distinct project, separate keys, a test environment without monetary value, and independent security and legal review before any public proposal. No currency issuance, sale, mining, wallet integration or payment requirement is part of the reader roadmap.

## Starting references

- [NIST IR 8202 · Blockchain Technology Overview](https://doi.org/10.6028/NIST.IR.8202)
- [RFC 9162 · Certificate Transparency Version 2.0](https://www.rfc-editor.org/rfc/rfc9162.html) describes transparency-log structures for certificates. Its log concepts are a reference for this research.
- [RFC 3161 · Time-Stamp Protocol](https://www.rfc-editor.org/rfc/rfc3161.html)
- [FIPS 204 · ML-DSA](https://doi.org/10.6028/NIST.FIPS.204) and [FIPS 205 · SLH-DSA](https://doi.org/10.6028/NIST.FIPS.205)
