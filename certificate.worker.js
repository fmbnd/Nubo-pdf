import { inspectIdentity, signRequest } from "./certificate-signing.js";

// One disposable worker per certificate. No chain fetching, OCSP, timestamping
// service, persistent storage or private key transfer back to the editor.
let identity;
self.onmessage = async ({ data }) => {
  try {
    if (data.file && !identity) {
      identity = await inspectIdentity(
        new Uint8Array(await data.file.arrayBuffer()),
        data.password,
      );
      self.postMessage({ summary: identity.summary });
      return;
    }
    const selected = identity;
    identity = null;
    const bytes = await signRequest(data.bytes, data.name, selected);
    self.postMessage({ bytes }, [bytes.buffer]);
  } catch (e) {
    // Never return underlying parser messages or certificate contents in errors.
    const reason =
      /^(Cannot open this certificate|This certificate is outside|Use an end-user|Use an RSA certificate)/.test(
        e.message,
      )
        ? e.message
        : "Certificate signing failed. No signed copy was exported.";
    self.postMessage({ error: reason });
  }
};
