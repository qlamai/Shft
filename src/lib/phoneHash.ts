import * as Crypto from 'expo-crypto';

/**
 * Normalize a raw phone string to E.164 format.
 * Defaults 10-digit Indian numbers (and 0-prefixed 11-digit numbers) to +91.
 * Returns null if the phone number cannot be parsed into a valid E.164 string.
 */
export function normalizePhoneToE164(
  rawPhone: string,
  defaultCountryPrefix = '+91',
): string | null {
  const trimmed = rawPhone.trim();
  if (!trimmed) return null;

  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) return null;

  if (hasPlus) {
    return `+${digits}`;
  }

  // Strip domestic trunk 0 (e.g. 09876543210 -> 9876543210)
  const national = digits.length === 11 && digits.startsWith('0') ? digits.slice(1) : digits;

  // If already starts with 91 and length is 12 (91 + 10 digits)
  if (national.length === 12 && national.startsWith('91')) {
    return `+${national}`;
  }

  if (national.length === 10) {
    return `${defaultCountryPrefix}${national}`;
  }

  return `${defaultCountryPrefix}${national}`;
}

/**
 * Hash an E.164 phone number locally using SHA-256.
 * Returns a 64-character lowercase hex string.
 * Raw numbers are never sent to the server.
 */
export async function hashPhoneE164(e164Phone: string): Promise<string> {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, e164Phone);
}

/**
 * Convenience helper to normalize and SHA-256 hash a raw phone number in one call.
 * Returns { e164, hash } if valid, or null if invalid.
 */
export async function normalizeAndHashPhone(
  rawPhone: string,
  defaultCountryPrefix = '+91',
): Promise<{ e164: string; hash: string } | null> {
  const e164 = normalizePhoneToE164(rawPhone, defaultCountryPrefix);
  if (!e164) return null;
  const hash = await hashPhoneE164(e164);
  return { e164, hash };
}

/**
 * Check if a raw phone string can be normalized to a valid E.164 format.
 */
export function isValidPhone(
  rawPhone: string,
  defaultCountryPrefix = '+91',
): boolean {
  return normalizePhoneToE164(rawPhone, defaultCountryPrefix) !== null;
}
