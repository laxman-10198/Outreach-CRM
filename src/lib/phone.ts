import { getCountries, getCountryCallingCode, isValidPhoneNumber, parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";

export const DEFAULT_PHONE_COUNTRY: CountryCode = "IN";

type Country = { iso: CountryCode; name: string; code: string; flag: string };

const flagOf = (iso: string) => String.fromCodePoint(...[...iso.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));

let cache: Country[] | null = null;
/** Every country libphonenumber knows, with its English name, calling code and flag, sorted by name. */
export function phoneCountries(): Country[] {
  if (cache) return cache;
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  cache = getCountries()
    .map((iso) => ({ iso, name: names.of(iso) ?? iso, code: getCountryCallingCode(iso), flag: flagOf(iso) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return cache;
}

/** Empty, or a valid number in full international form. */
export function isPhoneOk(value: string | undefined | null) {
  return !value || isValidPhoneNumber(value);
}

/** Splits a saved value into a country and the number typed after the code. Values without a code keep the default country. */
export function splitPhone(value: string, fallback: CountryCode): { country: CountryCode; national: string } {
  if (!value) return { country: fallback, national: "" };
  const p = value.trim().startsWith("+") ? parsePhoneNumberFromString(value) : undefined;
  if (p?.country) return { country: p.country, national: p.formatNational() };
  if (p) return { country: fallback, national: p.nationalNumber };
  return { country: fallback, national: value };
}

/** The value to save: full international form (+919876543210) when valid, otherwise +<code><digits> so it can be flagged. */
export function joinPhone(country: CountryCode, national: string) {
  const digits = national.replace(/\D/g, "");
  if (!digits) return "";
  const p = parsePhoneNumberFromString(national, country);
  if (p?.isValid()) return p.number;
  return `+${getCountryCallingCode(country)}${digits.replace(/^0+/, "")}`;
}

