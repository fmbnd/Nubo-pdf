import {
  Encrypter,
  Decrypter,
  generateHybridIdentity,
  identityToRecipient,
} from "age-encryption";

// The public key and identity formats are defined by age. Restrict exports to
// one native hybrid recipient, then let age validate and encode the key.
function requireRecipient(recipient) {
  if (!/^age1pq1[a-z0-9]+$/.test(recipient)) {
    throw new Error("Expected a hybrid age public key.");
  }
  const writer = new Encrypter();
  writer.addRecipient(recipient);
  return writer;
}

export async function createKeys(passphrase) {
  if (passphrase.trim().length < 16) throw new Error("Passphrase too short.");
  const identity = await generateHybridIdentity();
  const recipient = await identityToRecipient(identity);
  requireRecipient(recipient);
  const writer = new Encrypter();
  writer.setPassphrase(passphrase);
  const lockedKey = await writer.encrypt(identity + "\n");
  return { recipient, lockedKey };
}

export function protectPdf(bytes, recipient) {
  return requireRecipient(recipient).encrypt(bytes);
}

export async function unlockPdf(ciphertext, lockedKey, passphrase) {
  const keyReader = new Decrypter();
  keyReader.addPassphrase(passphrase);
  // age-keygen files may also include public information in comment lines.
  const identities = (await keyReader.decrypt(lockedKey, "text"))
    .split(/\r?\n/)
    .filter((line) => line && !line.startsWith("#"));
  const [identity] = identities;
  if (identities.length !== 1 || !identity.startsWith("AGE-SECRET-KEY-PQ-1")) {
    throw new Error("Expected a hybrid age identity.");
  }
  const reader = new Decrypter();
  reader.addIdentity(identity);
  return reader.decrypt(ciphertext);
}
