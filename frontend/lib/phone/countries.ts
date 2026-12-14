/**
 * Countries offered by the mobile number field. The ISO code is what is sent — the backend
 * validates and normalises the number for that country (libphonenumber), and the ISO code
 * rather than the dial code is what disambiguates shared codes such as +1.
 */
export interface Country {
  iso: string;
  name: string;
  dial: string;
  flag: string;
  /** How many digits a mobile number has there, without the country code or a leading 0. */
  digits: readonly [min: number, max: number];
  /** Whether people write a leading 0 (trunk prefix) at home, e.g. 07700 900123 in the UK. */
  trunk: boolean;
  /** An example mobile number, used as the field's placeholder. */
  example: string;
}

export const COUNTRIES: readonly Country[] = [
  { iso: 'IN', name: 'India', dial: '+91', flag: '🇮🇳', digits: [10, 10], trunk: true, example: '98765 43210' },
  { iso: 'US', name: 'United States', dial: '+1', flag: '🇺🇸', digits: [10, 10], trunk: false, example: '201 555 0123' },
  { iso: 'GB', name: 'United Kingdom', dial: '+44', flag: '🇬🇧', digits: [10, 10], trunk: true, example: '7400 123456' },
  { iso: 'CA', name: 'Canada', dial: '+1', flag: '🇨🇦', digits: [10, 10], trunk: false, example: '506 234 5678' },
  { iso: 'AU', name: 'Australia', dial: '+61', flag: '🇦🇺', digits: [9, 9], trunk: true, example: '412 345 678' },
  { iso: 'AE', name: 'United Arab Emirates', dial: '+971', flag: '🇦🇪', digits: [9, 9], trunk: true, example: '50 123 4567' },
  { iso: 'SA', name: 'Saudi Arabia', dial: '+966', flag: '🇸🇦', digits: [9, 9], trunk: true, example: '51 234 5678' },
  { iso: 'QA', name: 'Qatar', dial: '+974', flag: '🇶🇦', digits: [8, 8], trunk: false, example: '3312 3456' },
  { iso: 'SG', name: 'Singapore', dial: '+65', flag: '🇸🇬', digits: [8, 8], trunk: false, example: '8123 4567' },
  { iso: 'MY', name: 'Malaysia', dial: '+60', flag: '🇲🇾', digits: [9, 10], trunk: true, example: '12 345 6789' },
  { iso: 'NP', name: 'Nepal', dial: '+977', flag: '🇳🇵', digits: [10, 10], trunk: false, example: '984 1234567' },
  { iso: 'BD', name: 'Bangladesh', dial: '+880', flag: '🇧🇩', digits: [10, 10], trunk: true, example: '1812 345678' },
  { iso: 'LK', name: 'Sri Lanka', dial: '+94', flag: '🇱🇰', digits: [9, 9], trunk: true, example: '71 234 5678' },
  { iso: 'DE', name: 'Germany', dial: '+49', flag: '🇩🇪', digits: [10, 11], trunk: true, example: '1512 3456789' },
  { iso: 'FR', name: 'France', dial: '+33', flag: '🇫🇷', digits: [9, 9], trunk: true, example: '6 12 34 56 78' },
  { iso: 'NL', name: 'Netherlands', dial: '+31', flag: '🇳🇱', digits: [9, 9], trunk: true, example: '6 12345678' },
  { iso: 'ZA', name: 'South Africa', dial: '+27', flag: '🇿🇦', digits: [9, 9], trunk: true, example: '71 123 4567' },
  { iso: 'NZ', name: 'New Zealand', dial: '+64', flag: '🇳🇿', digits: [8, 10], trunk: true, example: '21 123 4567' },
  { iso: 'KE', name: 'Kenya', dial: '+254', flag: '🇰🇪', digits: [9, 9], trunk: true, example: '712 123456' },
  { iso: 'NG', name: 'Nigeria', dial: '+234', flag: '🇳🇬', digits: [10, 10], trunk: true, example: '802 123 4567' },
];

export const DEFAULT_COUNTRY = 'IN';

export function countryFor(iso: string): Country {
  return COUNTRIES.find((c) => c.iso === iso) ?? COUNTRIES[0]!;
}

/** The most digits the field accepts for this country: one more when the number starts with a trunk 0. */
export function maxDigitsFor(iso: string, value: string): number {
  const { digits, trunk } = countryFor(iso);
  return digits[1] + (trunk && value.replace(/\D/g, '').startsWith('0') ? 1 : 0);
}

/**
 * Cleans what was typed or pasted into the number field: the country's own code dropped, digits
 * and the usual separators only, cut off once the country's digit limit is reached.
 */
export function clampNationalNumber(value: string, iso: string): string {
  // A pasted international number ("+91 98765 43210"): drop the country's own code first.
  const dial = countryFor(iso).dial;
  const trimmed = value.trimStart();
  const national = trimmed.startsWith(dial) ? trimmed.slice(dial.length) : trimmed.startsWith('00' + dial.slice(1)) ? trimmed.slice(dial.length + 1) : value;
  const cleaned = national.replace(/[^\d\s()-]/g, '').trimStart();
  const max = maxDigitsFor(iso, cleaned);
  let seen = 0;
  let out = '';
  for (const ch of cleaned) {
    if (/\d/.test(ch)) {
      if (seen === max) break;
      seen += 1;
    }
    out += ch;
  }
  return out;
}

/**
 * A light browser-side check: the right number of digits for the country (a leading trunk 0
 * allowed); the backend does the real validation.
 */
export function looksLikeNationalNumber(value: string, iso: string = DEFAULT_COUNTRY): boolean {
  const raw = value.replace(/[\s()-]/g, '');
  if (!/^\d+$/.test(raw)) return false;
  const { digits, trunk } = countryFor(iso);
  const national = trunk && raw.startsWith('0') ? raw.slice(1) : raw;
  return national.length >= digits[0] && national.length <= digits[1];
}
