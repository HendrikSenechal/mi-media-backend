import { BadRequestException } from '@nestjs/common';

// Turns what was typed into the stored form, or refuses it with a message
// the webapp shows next to the field. Empty input means "no value".

const empty = (value: string | null | undefined) => !value?.trim();

/** Belgian enterprise number as 10 digits, checked with its check digits. */
export function normalizeEnterpriseNumber(
  value: string | null | undefined,
): string | null {
  if (empty(value)) return null;
  let digits = value!.replace(/^\s*BE/i, '').replace(/\D/g, '');
  // Old numbers had 9 digits: a leading 0 makes them current
  if (digits.length === 9) digits = `0${digits}`;
  const valid =
    /^[01]\d{9}$/.test(digits) &&
    97 - (Number(digits.slice(0, 8)) % 97) === Number(digits.slice(8));
  if (!valid) {
    throw new BadRequestException(
      'This is not a valid Belgian enterprise number',
    );
  }
  return digits;
}

/** Phone number in international format (+3291234567); Belgian by default. */
export function normalizeTelephone(
  value: string | null | undefined,
): string | null {
  if (empty(value)) return null;
  let phone = value!.replace(/[\s./()-]/g, '');
  if (phone.startsWith('00')) phone = `+${phone.slice(2)}`;
  else if (phone.startsWith('0')) phone = `+32${phone.slice(1)}`;
  if (!/^\+\d{8,15}$/.test(phone)) {
    throw new BadRequestException('This is not a valid phone number');
  }
  return phone;
}

/** Website as a full https address. */
export function normalizeWebsite(
  value: string | null | undefined,
): string | null {
  if (empty(value)) return null;
  let url = value!.trim();
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  try {
    const parsed = new URL(url);
    if (!parsed.hostname.includes('.')) throw new Error('no domain');
    return parsed.toString().replace(/\/$/, '');
  } catch {
    throw new BadRequestException('This is not a valid website address');
  }
}

/**
 * A VAT number in one comparable form: country code plus digits, Belgian
 * numbers always 10 digits (BE0123456749). Bare digits count as Belgian.
 * Null when there's nothing usable.
 */
export function normalizeVat(value: string | null | undefined): string | null {
  if (empty(value)) return null;
  let vat = value!.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (/^\d{9,10}$/.test(vat)) vat = `BE${vat}`;
  if (/^BE\d{9}$/.test(vat)) vat = `BE0${vat.slice(2)}`;
  return /^[A-Z]{2}[0-9A-Z]{8,12}$/.test(vat) ? vat : null;
}

/** The Belgian enterprise number inside a normalized VAT number, if any. */
export const enterpriseNumberFromVat = (vat: string | null) =>
  vat && /^BE\d{10}$/.test(vat) ? vat.slice(2) : null;

/** Trimmed text, or null when empty. */
export const text = (value: string | null | undefined) =>
  empty(value) ? null : value!.trim();
