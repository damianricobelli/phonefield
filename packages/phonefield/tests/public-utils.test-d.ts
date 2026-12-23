import type * as Utils from "../src/public-utils.js";

export type Parse = typeof Utils.parse;
export type IsValid = typeof Utils.isValid;
export type BuildValue = typeof Utils.buildValue;
export type FromFormData = typeof Utils.fromFormData;
export type ToFormValue = typeof Utils.toFormValue;
export type GetCountries = typeof Utils.getCountries;
export type Countries = typeof Utils.countries;

// Form libraries start from source fields; validate them without building a Value.
declare const isValid: typeof Utils.isValid;
declare const parse: typeof Utils.parse;
export const validatesInputValue: boolean = isValid({
	countryIso2: "US",
	nationalNumber: "",
});
export const parsesInputValue = parse({
	countryIso2: "US",
	nationalNumber: "2025550123",
});
// A complete Value literal still type-checks.
export const validatesValue: boolean = isValid({
	countryIso2: "US",
	countryDialCode: "+1",
	nationalNumber: "2025550123",
	e164: "+12025550123",
	isValid: true,
});

declare const buildValue: typeof Utils.buildValue;
declare const fromE164: typeof Utils.fromE164;
export const builtFromCode = buildValue("US", "2025550123", { format: false });
export const builtWithBoolean = buildValue(
	{ iso2: "US", name: "United States", dialCode: "+1" },
	"2025550123",
	true,
);
// @ts-expect-error The country must be an ISO2 code.
export const builtFromName = buildValue("United States", "2025550123");
export const fromStored: ReturnType<typeof Utils.fromE164> = fromE164(null, {
	country: "US",
});

// @ts-expect-error Internal locale normalization is not part of phonefield/utils.
export type InternalNormalizeLang = typeof Utils.normalizeLang;
// @ts-expect-error Internal digit handling is not part of phonefield/utils.
export type InternalOnlyDigits = typeof Utils.onlyDigits;
// @ts-expect-error Internal country resolution is not part of phonefield/utils.
export type InternalResolveCountry = typeof Utils.resolveCountry;
// @ts-expect-error Use named exports (or import * as PhoneFieldUtils) instead.
export type RemovedFacade = typeof Utils.PhoneFieldUtils;
