import type { PhoneNumber } from "libphonenumber-js/min/es6";
import { getExampleNumber as getExamplePhoneNumber } from "./examples.js";
import type { PhoneField } from "./shared-types.js";
import {
	buildValueForCode,
	createLazyCountriesMap,
	getCountriesMap,
	isValidPhoneField,
	parsePhoneField,
	fromFormData as parsePhoneFieldFormData,
	toFormValue as serializePhoneFieldValue,
	valueFromE164,
} from "./utils.js";

/**
 * Parse a strict phone string, or a value's `countryIso2` and `nationalNumber`,
 * into libphonenumber data. Accepts `PhoneField.Value` and `PhoneField.InputValue`.
 */
export function parse(
	value: string | PhoneField.Value | PhoneField.InputValue,
	options?: PhoneField.ParseOptions,
): PhoneNumber | undefined {
	return parsePhoneField(value, options);
}

/**
 * Validate a strict phone string, or a value against its selected country.
 * Accepts `PhoneField.Value` and `PhoneField.InputValue` (`{ countryIso2,
 * nationalNumber }`), and revalidates instead of trusting `isValid`.
 */
export function isValid(
	value: string | PhoneField.Value | PhoneField.InputValue,
	options?: PhoneField.ParseOptions,
): boolean {
	return isValidPhoneField(value, options);
}

/**
 * Build a canonical value from a country and a national or international number.
 * The country is an ISO2 code or a `PhoneField.Country`.
 * @throws If the country is not a supported ISO2 code.
 */
export function buildValue(
	country: PhoneField.CountryCode | PhoneField.Country,
	number: string,
	options?: {
		/** Format the national number, like Root's `formatOnType`. @default true */
		format?: boolean;
	},
): PhoneField.Value;
/** Build a canonical value. `true` formats the national number. */
export function buildValue(
	country: PhoneField.CountryCode | PhoneField.Country,
	number: string,
	formatOnType: boolean,
): PhoneField.Value;
export function buildValue(
	country: PhoneField.CountryCode | PhoneField.Country,
	number: string,
	options: boolean | { format?: boolean } = {},
): PhoneField.Value {
	return buildValueForCode(
		typeof country === "string" ? country : country.iso2,
		number,
		typeof options === "boolean" ? options : (options.format ?? true),
	);
}

/**
 * Build a value from a stored E.164 number, e.g. for `defaultValue`. Returns
 * `undefined` for empty text or a number that is not international.
 */
export function fromE164(
	e164: string | null | undefined,
	options?: {
		/**
		 * Keeps this country when it shares the number's calling code, e.g.
		 * `"AX"` for a number that would otherwise resolve to Finland.
		 */
		country?: PhoneField.CountryCode;
	},
): PhoneField.Value | undefined {
	return valueFromE164(e164, options?.country);
}

/**
 * Validate a submitted entry and rebuild a canonical value. Reads both of
 * Root's `formValue` formats.
 */
export function fromFormData(
	formData: FormData,
	name: string,
): PhoneField.Value | null {
	return parsePhoneFieldFormData(formData, name);
}

/** Return the minimal source fields serialized by PhoneField.Root. */
export function toFormValue(value: PhoneField.Value): PhoneField.FormValue {
	return serializePhoneFieldValue(value);
}

/** Return localized, runtime-immutable country metadata. */
export function getCountries(lang?: PhoneField.Lang): PhoneField.CountryMap {
	return getCountriesMap(lang);
}

/** Default English country metadata, built the first time it is read. */
export const countries: PhoneField.CountryMap =
	/* @__PURE__ */ createLazyCountriesMap();

/**
 * Example mobile number for a country, formatted nationally by default.
 * Pair it with `PhoneField.Input`'s function placeholder.
 */
export function getExampleNumber(
	country: PhoneField.CountryCode,
	format: "national" | "international" = "national",
): string | undefined {
	return getExamplePhoneNumber(country, format);
}
