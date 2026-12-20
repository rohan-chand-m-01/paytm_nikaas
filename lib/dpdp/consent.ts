export function createDpdpConsentId(timestamp = Date.now()) {
  return `DPDP-${new Date(timestamp).toISOString()}-${crypto.randomUUID()}`;
}
