import { Certificate } from "pkijs";

const documentSigning = "1.3.6.1.5.5.7.3.36";
const compatiblePurposes = new Set(["1.3.6.1.5.5.7.3.2", "1.3.6.1.5.5.7.3.4"]);
const extension = (cert, id) =>
  cert.extensions?.find((ext) => ext.extnID === id);
const usageBits = (cert) =>
  extension(cert, "2.5.29.15")?.parsedValue?.valueBlock?.valueHexView?.[0] ?? 0;

// A local compatibility decision. The presence of these OIDs cannot identify
// an ICP-Brasil certificate or establish that the issuer permits PDF signing.
export function checkPurpose(cert) {
  const usage = usageBits(cert);
  if (extension(cert, "2.5.29.19")?.parsedValue?.cA || !(usage & 0xc0))
    throw Error("Use an end-user certificate with signing key usage.");
  const eku = extension(cert, "2.5.29.37");
  if (!eku) return "";
  const purposes = eku.parsedValue?.keyPurposes;
  if (purposes?.includes(documentSigning)) return "";
  if (
    !eku.critical &&
    usage & 0x80 &&
    purposes?.length &&
    purposes.every((oid) => compatiblePurposes.has(oid))
  ) {
    return "This certificate lists client authentication or email protection, without an explicit document signing purpose. Use only a test certificate whose issuer permits document signing. This does not establish ICP-Brasil status.";
  }
  throw Error(
    "Certificate purpose does not include a supported document signing use.",
  );
}

// Inspect only the PKCS#12 contents. A missing trust anchor is common and
// does not necessarily imply that an intermediate is missing. Never fetch it.
export async function inspectIssuerLinks(leaf, chain) {
  if (chain.length > 32)
    return "Too many certificates to check all issuer links locally.";
  const available = new Set(chain.map((bytes) => Certificate.fromBER(bytes)));
  let current = leaf;
  for (let level = 0; level <= chain.length; level++) {
    if (current.issuer.isEqual(current.subject)) {
      if (!(await current.verify(current).catch(() => false)))
        return "The self-issued certificate could not be verified.";
      return current === leaf
        ? "Self-issued test certificate. No independent issuer has been established."
        : "The supplied issuer links match a self-signed root. That root has not been trusted.";
    }
    const candidates = [...available].filter((c) =>
      current.issuer.isEqual(c.subject),
    );
    if (!candidates.length)
      return level === 0
        ? "The issuer certificate is missing. Other readers may need additional certificates to build a trust chain."
        : "The supplied chain ends before a root. A higher issuer or the root may be missing.";
    let issuer;
    for (const candidate of candidates) {
      if (
        !extension(candidate, "2.5.29.19")?.parsedValue?.cA ||
        (extension(candidate, "2.5.29.15") && !(usageBits(candidate) & 4))
      )
        continue;
      if (await current.verify(candidate).catch(() => false)) {
        issuer = candidate;
        break;
      }
    }
    if (!issuer)
      return "The issuer name matches, but an issuer signature or certificate signing permission could not be verified.";
    if (
      !(
        issuer.notBefore.value.getTime() <= Date.now() &&
        Date.now() <= issuer.notAfter.value.getTime()
      )
    )
      return "An issuer certificate is outside its validity dates.";
    available.delete(issuer);
    current = issuer;
  }
  return "Could not check the supplied issuer links.";
}
