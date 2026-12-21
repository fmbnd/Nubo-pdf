import { createKeys, protectPdf, unlockPdf } from "./protection.js";

// A fresh worker per operation keeps the key passphrase work off the UI thread.
// Never return raw private keys, passphrases or library errors to the page.
self.onmessage = async ({ data }) => {
  try {
    if (data.action === "create") {
      const keys = await createKeys(data.passphrase);
      self.postMessage(keys, [keys.lockedKey.buffer]);
    } else if (data.action === "encrypt") {
      const sealed = await protectPdf(data.pdf, data.recipient);
      self.postMessage({ sealed }, [sealed.buffer]);
    } else if (data.action === "unlock") {
      const pdf = await unlockPdf(
        new Uint8Array(await data.file.arrayBuffer()),
        new Uint8Array(await data.key.arrayBuffer()),
        data.passphrase,
      );
      self.postMessage({ pdf }, [pdf.buffer]);
    } else {
      self.postMessage({ failed: true });
    }
  } catch {
    self.postMessage({ failed: true });
  }
};
