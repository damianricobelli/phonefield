import { getExampleNumber as getLibExampleNumber } from "libphonenumber-js/core/es6";
import metadata from "libphonenumber-js/min/metadata";
import mobileExamples from "libphonenumber-js/mobile/examples";
import type { PhoneFieldCountryCode } from "./types.js";

/**
 * Returns an example mobile number for a country, formatted nationally by
 * default. Useful as an input placeholder.
 */
export function getExampleNumber(
	countryIso2: PhoneFieldCountryCode,
	format: "national" | "international" = "national",
) {
	const example = getLibExampleNumber(countryIso2, mobileExamples, metadata);
	if (!example) return undefined;
	return format === "international"
		? example.formatInternational()
		: example.formatNational();
}
