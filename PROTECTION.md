# Protecting a PDF in Nubo

**Experimental.** Try the included sample first. This integration has functional tests and has not had an independent security audit. Keep a separate secure backup of anything important.

## Choose a protection method

| Method | What you download | What the recipient needs |
| --- | --- | --- |
| Password | A standard PDF protected with AES-256, revision 6 | The shared password and a compatible PDF reader |
| Recipient key | A hybrid age file containing the PDF | A matching private identity, its passphrase and Nubo or a compatible age tool |

### Password

Choose **Protect → Password** on an editable, unsigned document. Enter and confirm a unique password, then choose **Protect with password → Download protected PDF**. Prefer a randomly generated password from a password manager. Nubo requires 12 or more characters, limits input to 127 UTF-8 bytes and checks the result with PDFium before enabling the download. Send the password through a separate trusted channel. Anyone with the password has full access to the document.

New PDF passwords use Unicode NFKC normalization before confirmation, length checks and export. An accented character and its equivalent combining sequence produce the same password. Compatibility variants can also become identical. If the new password changes during normalization, a warning appears as you type. Some other readers only accept the normalized spelling. Confirm you can reopen the file before relying on the password. This implements normalization only, without the full SASLprep profile. When opening an existing PDF, Nubo tries the exact input first. If the reader reports a password error and the normalized version differs, Nubo also tries that spelling. Use the original spelling for older files. This behavior does not change age key passphrases.

Password is the default in the 0.4 preview. The export worker uses [LibPDF](https://www.npmjs.com/package/@libpdf/core) with AES-256 and Web Crypto randomness. PDFium independently checks the password, encryption revision and page count before download. An unavailable randomness provider or failed verification stops the export. See [the security policy](SECURITY.md) for advice about older development copies.

Open the protected PDF with **Open PDF**. Nubo uses PDF.js for read-only viewing and searching. **Save copy** downloads the original encrypted bytes. Editing, browser drafts and re-protection are disabled for this viewing mode. Keep an editable source separately if you need one.

### Recipient key

Choose **Protect → Recipient key** to generate test keys, encrypt or unlock a copy. The PDF goes into a separate age container. Test the complete workflow before relying on it. A reliable backup matters because no recovery service is available.

## Choose the right file

| File | What to do with it |
| --- | --- |
| `Nubo-public-….txt` | Give this public key to people who want to send you files. Verify its fingerprint separately. |
| `Nubo-private-….key.age` | Keep this encrypted private key secret. Back it up separately from the passphrase. Never send it with a document. |
| `Protected.pdf.age` | Share this encrypted copy with the intended recipient. It contains the current PDF, including edits. Rename it if needed, keeping the .age extension. A filename may reveal sensitive information. |
| `Protected.pdf` | A password-protected export prompts for the PDF password. |
| Regular `*.pdf` | A regular export is readable by anyone with the file. Protecting a copy leaves the original, older exports and backups as they were. |

## First use with a recipient key

1. Run a trusted build on localhost or over HTTPS. Open **Protect → Recipient key → Create keys**.
2. Use a long random passphrase from a password manager. Nubo requires at least 16 characters. Length alone cannot guarantee strength.
3. Select **Generate key pair**. Download your encrypted private key first and then your public key. Check both files before closing the dialog. Save a backup of your encrypted private key outside the downloads folder.
4. Under **Encrypt**, choose your own public key. Check its fingerprint against the one shown during key creation. Choose **Encrypt copy → Download encrypted copy**.
5. Under **Unlock**, choose the encrypted PDF, your encrypted private key and its passphrase. You can also open an .age file with **Open PDF**. Check the document and your edits.

To receive a document, share **only your public key**. To send a document, select the recipient’s public key. Verify the complete fingerprint with them through a separate trusted channel, such as an in-person comparison. The fingerprint is the SHA-256 digest of the trimmed, UTF-8 public key string. The short suffix in each key filename helps pair the files. Always compare the full fingerprint.

Only one recipient is supported per export. If you encrypt for another person, your own key cannot reopen their copy. Make a separate protected copy for yourself if needed.

## After unlocking an age file

The PDF is readable in the tab. Files with signature indicators open read-only. Other supported files can be edited in memory. Nubo disables local drafts for the unlocked document. Protecting a copy of a regular PDF leaves any previously enabled, unencrypted browser drafts intact. After checking your download, use **Protect → Delete local draft** to remove the active draft and turn off automatic saving. This requires confirmation. Check **Reader settings** for other drafts. To save changes to an editable document with protection, choose **Protect → Recipient key → Encrypt** again and verify the recipient. **Export unencrypted PDF** explicitly asks for confirmation. Close the tab when done. Nubo provides no guarantee of secure memory erasure.

Anyone with the public key can create an encrypted file for that recipient. Successful decryption establishes neither sender identity nor the safety of the embedded document. Open files only from trusted sources.

## Format and limitations

- [age-encryption](https://github.com/FiloSottile/typage) implements the [age file format](https://c2sp.org/age). Nubo accepts one native hybrid public key starting with `age1pq1`. Nubo excludes classic-only recipients from this export option. The file uses authenticated encryption and a hybrid ML-KEM-768 + X25519 recipient. [NIST FIPS 203](https://csrc.nist.gov/pubs/fips/203/final) standardizes ML-KEM. This does not certify Nubo or guarantee immunity to future attacks.
- A separate passphrase-encrypted age file protects the private identity. Nubo uses the library’s scrypt defaults. Only import your own trusted key files. A weak passphrase can put the private key at risk. Neither the app nor its maintainers can reset a passphrase or restore a lost key.
- Nubo processes the files locally and does not persist keys or passphrases in browser storage. Browser downloads, password managers, device backups, malware and compromised app code are outside this protection. Review which folders your device syncs.
- The encrypted copy conceals the PDF content and its embedded metadata. File size, format and external filename remain visible. Encryption does not remove sensitive information from the document, sign it or prevent the recipient from making copies.
- Use small PDFs. The editor keeps document versions in memory. Password protection of the private key can also use hundreds of megabytes of temporary memory. The encrypted file is a binary age container, separate from the PDF password feature in other readers.

## Open without Nubo

Use [age 1.3 or later](https://github.com/FiloSottile/age/releases/tag/v1.3.0) with hybrid support. Substitute the actual private key filename and choose a new output file in a secure location. The tool prompts for the key passphrase.

```sh
age -d -i Nubo-private-EXAMPLE.key.age -o recovered.pdf Protected.pdf.age
```

The output is a plaintext PDF. To encrypt a PDF for a Nubo public key using the age command line, run the following.

```sh
age -R Nubo-public-EXAMPLE.txt -o Protected.pdf.age original.pdf
```


## How to verify the integration

The [review guide](docs/phase-3-review.md) covers password checks with pypdf, interoperability with age 1.4 in both directions and offline tests. The test suite also checks rejected input, mismatched test keys, a changed ciphertext and the unencrypted export warning. A successful round trip shows that the software handles these files as expected. It does not prove resistance to future quantum computers. The application has no quantum hardware dependency, independent audit or guarantee of immunity.
