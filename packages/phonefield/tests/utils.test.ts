import { describe, expect, it, vi } from "vitest";
import * as PhoneFieldUtils from "../src/public-utils";
import type {
	PhoneFieldCountry,
	PhoneFieldCountryMap,
	PhoneFieldValue,
} from "../src/types";
import {
	buildValue,
	DEFAULT_COUNTRY,
	defaultCountrySearchText,
	fromFormData,
	getCountriesMap,
	getDefaultCountriesMap,
	isPhoneFieldValue,
	isTooLong,
	isValidForCountry,
	isValidPhoneField,
	normalizeLang,
	onlyDigits,
	parsePhoneField,
	resolveCountry,
	toAvailableCountries,
	toCountryGroups,
} from "../src/utils";

const US: PhoneFieldCountry = {
	iso2: "US",
	name: "United States",
	dialCode: "+1",
	flag: "🇺🇸",
};

const AR: PhoneFieldCountry = {
	iso2: "AR",
	name: "Argentina",
	dialCode: "+54",
	flag: "🇦🇷",
};

const FIXTURE_COUNTRIES_MAP: PhoneFieldCountryMap = new Map([
	[US.iso2, US],
	[AR.iso2, AR],
]);

const VALID_PHONE_FIELD_VALUE: PhoneFieldValue = {
	countryIso2: "US",
	countryDialCode: "+1",
	nationalNumber: "(202) 555-0123",
	e164: "+12025550123",
	isValid: true,
};

describe("normalizeLang", () => {
	it("returns 'en' when no lang is provided", () => {
		expect(normalizeLang()).toBe("en");
	});

	it("canonicalizes locale values", () => {
		expect(normalizeLang("EN-us")).toBe("en-US");
		expect(normalizeLang(["es-ar", "en-US"])).toBe("es-AR");
	});

	it("falls back to English when canonicalization throws", () => {
		const spy = vi.spyOn(Intl, "getCanonicalLocales").mockImplementation(() => {
			throw new RangeError("bad locale");
		});

		expect(normalizeLang("custom-locale")).toBe("en");
		expect(normalizeLang(["x-one", "x-two"])).toBe("en");

		spy.mockRestore();
	});

	it("does not propagate invalid locale tags", () => {
		expect(normalizeLang("not_a_locale")).toBe("en");
		expect(getCountriesMap("not_a_locale")).toBe(getCountriesMap("en"));
	});
});

describe("countries map helpers", () => {
	it("returns a cached map per normalized language", () => {
		const enMapA = getCountriesMap("en-us");
		const enMapB = getCountriesMap("en-US");
		const esMap = getCountriesMap("es");

		expect(enMapA).toBe(enMapB);
		expect(esMap).not.toBe(enMapA);
		expect(enMapA.size).toBeGreaterThan(0);
		expect(enMapA.get(DEFAULT_COUNTRY)?.dialCode).toBe("+1");
	});

	it("returns the default map for english", () => {
		expect(getDefaultCountriesMap()).toBe(getCountriesMap("en"));
	});

	it("does not expose mutable cached maps or country records", () => {
		const countries = getDefaultCountriesMap();
		const us = countries.get("US");

		expect("set" in countries).toBe(false);
		expect("delete" in countries).toBe(false);
		expect(Object.isFrozen(us)).toBe(true);
	});

	it("bounds the localized country-map cache", () => {
		const first = getCountriesMap("en-US");
		for (const locale of [
			"fr",
			"de",
			"es",
			"it",
			"pt",
			"nl",
			"pl",
			"ja",
			"ko",
			"zh",
			"ar",
			"ru",
			"tr",
			"sv",
			"no",
			"da",
			"fi",
		]) {
			getCountriesMap(locale);
		}

		expect(getCountriesMap("en-US")).not.toBe(first);
	});
});

describe("primitive helpers", () => {
	it("keeps only digits", () => {
		expect(onlyDigits(" +54 (11) 5555-5555 ")).toBe("541155555555");
	});

	it("builds country search text", () => {
		expect(defaultCountrySearchText(US)).toBe("United States US +1");
	});
});

describe("toAvailableCountries", () => {
	it("returns all map entries when no country list is provided", () => {
		expect(toAvailableCountries(FIXTURE_COUNTRIES_MAP)).toEqual([US, AR]);
	});

	it("deduplicates selected countries and ignores unknown ones", () => {
		const selected = toAvailableCountries(FIXTURE_COUNTRIES_MAP, [
			"AR",
			"AR",
			"XX",
			"US",
		] as never);

		expect(selected).toEqual([AR, US]);
	});

	it("throws when no valid countries are available", () => {
		expect(() =>
			toAvailableCountries(new Map() as PhoneFieldCountryMap),
		).toThrow("PhoneField.Root requires at least one valid country code.");

		expect(() =>
			toAvailableCountries(FIXTURE_COUNTRIES_MAP, ["ZZ"] as never),
		).toThrow("PhoneField.Root requires at least one valid country code.");
	});
});

describe("resolveCountry", () => {
	it("returns exact match when available", () => {
		expect(resolveCountry([US, AR], "AR")).toBe(AR);
	});

	it("falls back to US when selected country is missing", () => {
		expect(resolveCountry([AR, US], "BR")).toBe(US);
	});

	it("falls back to first country when US is not available", () => {
		expect(resolveCountry([AR], "BR")).toBe(AR);
	});

	it("throws when available list is empty", () => {
		expect(() => resolveCountry([])).toThrow(
			"PhoneField.Root requires at least one available country.",
		);
	});
});

describe("buildValue", () => {
	it("keeps raw number when formatOnType is false", () => {
		const built = buildValue(US, "(202) 555-0123", false);

		expect(built.countryIso2).toBe("US");
		expect(built.countryDialCode).toBe("+1");
		expect(built.nationalNumber).toBe("(202) 555-0123");
		expect(built.e164).toBe("+12025550123");
		expect(built.isValid).toBe(true);
	});

	it("returns empty/null values when number has no digits", () => {
		const built = buildValue(US, "abc", true);

		expect(built.nationalNumber).toBe("");
		expect(built.e164).toBeNull();
		expect(built.isValid).toBe(false);
	});

	it("normalizes dial code and validates generated e164", () => {
		const built = buildValue(US, "2025550123", true);

		expect(built.countryDialCode).toBe("+1");
		expect(onlyDigits(built.nationalNumber)).toBe("2025550123");
		expect(built.e164).toBe("+12025550123");
		expect(built.isValid).toBe(true);
	});

	it("removes national trunk prefixes from canonical E.164 values", () => {
		const countries = getCountriesMap("en");
		const gb = countries.get("GB");
		const ar = countries.get("AR");

		if (!gb || !ar) {
			throw new Error("Expected GB and AR in the default country map");
		}

		expect(buildValue(gb, "020 7946 0018", true)).toMatchObject({
			nationalNumber: "020 7946 0018",
			e164: "+442079460018",
			isValid: true,
		});
		expect(buildValue(ar, "011 4321-1234", true)).toMatchObject({
			nationalNumber: "011 4321-1234",
			e164: "+541143211234",
			isValid: true,
		});
	});
});

describe("parsePhoneField / isValidPhoneField", () => {
	it("parses strings with default country", () => {
		const parsed = parsePhoneField("2025550123", { defaultCountry: "US" });
		expect(parsed?.number).toBe("+12025550123");
	});

	it("rebuilds value objects from their source fields", () => {
		const parsed = parsePhoneField({
			...VALID_PHONE_FIELD_VALUE,
			e164: "+442079460018",
			isValid: false,
		});
		expect(parsed?.number).toBe("+12025550123");
	});

	it("falls back to raw national number when e164 is absent", () => {
		const parsed = parsePhoneField({
			...VALID_PHONE_FIELD_VALUE,
			e164: null,
			isValid: false,
		});

		expect(parsed?.number).toBe("+12025550123");
	});

	it("validates both raw strings and PhoneField values", () => {
		expect(isValidPhoneField("+12025550123")).toBe(true);
		expect(
			isValidPhoneField({
				...VALID_PHONE_FIELD_VALUE,
				e164: null,
				isValid: false,
			}),
		).toBe(true);
		expect(isValidPhoneField("123", { defaultCountry: "US" })).toBe(false);
	});

	it("validates source fields alone, like a form's default value", () => {
		expect(
			isValidPhoneField({ countryIso2: "US", nationalNumber: "2025550123" }),
		).toBe(true);
		expect(
			isValidPhoneField({ countryIso2: "US", nationalNumber: "(202) 555" }),
		).toBe(false);
		expect(isValidPhoneField({ countryIso2: "US", nationalNumber: "" })).toBe(
			false,
		);
		expect(
			PhoneFieldUtils.isValid({
				countryIso2: "AR",
				nationalNumber: "11 4321-1234",
			}),
		).toBe(true);
		expect(
			PhoneFieldUtils.parse({ countryIso2: "US", nationalNumber: "2025550123" })
				?.number,
		).toBe("+12025550123");
	});

	it("invalidates values whose detected country differs from countryIso2", () => {
		expect(
			isValidPhoneField({
				countryIso2: "US",
				countryDialCode: "+1",
				nationalNumber: "(416) 555-0199",
				e164: "+14165550199",
				isValid: true,
			}),
		).toBe(false);
	});

	it("uses strict string parsing unless extraction is explicitly enabled", () => {
		expect(parsePhoneField("Call +1 202 555 0123")?.number).toBeUndefined();
		expect(
			parsePhoneField("Call +1 202 555 0123", { extract: true })?.number,
		).toBe("+12025550123");
	});
});

describe("isPhoneFieldValue", () => {
	it("accepts a valid PhoneField value shape", () => {
		expect(isPhoneFieldValue(VALID_PHONE_FIELD_VALUE)).toBe(true);
	});

	it("rejects invalid shapes", () => {
		expect(isPhoneFieldValue(null)).toBe(false);
		expect(isPhoneFieldValue({})).toBe(false);
		expect(
			isPhoneFieldValue({
				...VALID_PHONE_FIELD_VALUE,
				isValid: "yes",
			}),
		).toBe(false);
	});

	it("rejects values whose derived fields are inconsistent", () => {
		expect(
			isPhoneFieldValue({
				...VALID_PHONE_FIELD_VALUE,
				e164: "+442079460018",
				isValid: true,
			}),
		).toBe(false);
		expect(
			isPhoneFieldValue({
				...VALID_PHONE_FIELD_VALUE,
				countryIso2: "ZZ",
			}),
		).toBe(false);
	});
});

describe("fromFormData", () => {
	it("parses valid JSON payloads", () => {
		const formData = new FormData();
		formData.set("phone", JSON.stringify(VALID_PHONE_FIELD_VALUE));

		expect(fromFormData(formData, "phone")).toEqual(VALID_PHONE_FIELD_VALUE);
	});

	it("returns null for missing, invalid or non-string payloads", () => {
		const invalidJson = new FormData();
		invalidJson.set("phone", "{");

		const invalidShape = new FormData();
		invalidShape.set("phone", JSON.stringify({ test: true }));

		const nonString = new FormData();
		nonString.set("phone", new File(["file"], "phone.txt"));

		expect(fromFormData(new FormData(), "phone")).toBeNull();
		expect(fromFormData(invalidJson, "phone")).toBeNull();
		expect(fromFormData(invalidShape, "phone")).toBeNull();
		expect(fromFormData(nonString, "phone")).toBeNull();
	});

	it("rejects oversized JSON before parsing derived or extra fields", () => {
		const formData = new FormData();
		formData.set(
			"phone",
			JSON.stringify({
				countryIso2: "US",
				nationalNumber: "2025550123",
				ignored: "x".repeat(2_000),
			}),
		);

		expect(fromFormData(formData, "phone")).toBeNull();
	});

	it("rebuilds derived fields from the submitted country and national number", () => {
		const formData = new FormData();
		formData.set(
			"phone",
			JSON.stringify({
				countryIso2: "GB",
				nationalNumber: "020 7946 0018",
				countryDialCode: "evil",
				e164: "+12025550123",
				isValid: false,
			}),
		);

		expect(fromFormData(formData, "phone")).toEqual({
			countryIso2: "GB",
			countryDialCode: "+44",
			nationalNumber: "020 7946 0018",
			e164: "+442079460018",
			isValid: true,
		});
	});

	it("accepts the minimal serialized shape and rejects unknown countries", () => {
		const minimal = new FormData();
		minimal.set(
			"phone",
			JSON.stringify({ countryIso2: "US", nationalNumber: "2025550123" }),
		);
		expect(fromFormData(minimal, "phone")).toMatchObject({
			countryIso2: "US",
			e164: "+12025550123",
			isValid: true,
		});

		const unknown = new FormData();
		unknown.set(
			"phone",
			JSON.stringify({ countryIso2: "ZZ", nationalNumber: "2025550123" }),
		);
		expect(fromFormData(unknown, "phone")).toBeNull();
	});
});

describe("public utility namespace", () => {
	it("exposes parse and validation helpers", () => {
		expect(PhoneFieldUtils.parse("+12025550123")?.number).toBe("+12025550123");
		expect(PhoneFieldUtils.isValid("+12025550123")).toBe(true);
	});

	it("exposes form-data and country helpers", () => {
		const formData = new FormData();
		formData.set("phone", JSON.stringify(VALID_PHONE_FIELD_VALUE));

		expect(PhoneFieldUtils.fromFormData(formData, "phone")).toEqual(
			VALID_PHONE_FIELD_VALUE,
		);
		expect(PhoneFieldUtils.toFormValue(VALID_PHONE_FIELD_VALUE)).toEqual({
			countryIso2: "US",
			nationalNumber: "(202) 555-0123",
		});
		expect(PhoneFieldUtils.getCountries("en")).toBe(getCountriesMap("en"));
		expect(PhoneFieldUtils.countries.get("US")).toEqual(
			getDefaultCountriesMap().get("US"),
		);
	});

	it("formats example numbers for placeholders", () => {
		expect(PhoneFieldUtils.getExampleNumber("US")).toBe("(201) 555-0123");
		expect(PhoneFieldUtils.getExampleNumber("GB", "international")).toBe(
			"+44 7400 123456",
		);
	});
});

describe("territories that share a numbering plan", () => {
	const countries = getCountriesMap("en");
	const cases = [
		["AX", "041 2345678"],
		["IM", "07924 123456"],
		["CX", "0412 345 678"],
		["VA", "312 345 6789"],
		["BL", "0690 00 12 34"],
		["SJ", "41 23 45 67"],
		["EH", "06 50 12 34 56"],
	] as const;

	it.each(cases)(
		"validates %s numbers for the territory itself",
		(iso2, number) => {
			const country = countries.get(iso2);
			if (!country) throw new Error(`${iso2} metadata missing`);
			const value = buildValue(country, number, true);
			expect(value.isValid).toBe(true);
			expect(isValidPhoneField(value)).toBe(true);
		},
	);

	it("still rejects a number from another region of a shared plan", () => {
		const canada = countries.get("CA");
		const unitedStates = countries.get("US");
		if (!canada || !unitedStates) throw new Error("NANPA metadata missing");
		expect(buildValue(canada, "2025550123", true).isValid).toBe(false);
		expect(buildValue(unitedStates, "4165550199", true).isValid).toBe(false);
		expect(isValidForCountry("CA", "4165550199")).toBe(true);
		expect(isValidForCountry("GB", "7797712345")).toBe(false);
		expect(isValidForCountry("JE", "7797712345")).toBe(true);
	});
});

describe("toCountryGroups", () => {
	const map = getCountriesMap("en");
	const available = toAvailableCountries(map, ["AR", "BR", "US"]);

	it("returns null when nothing is pinned", () => {
		expect(toCountryGroups(available)).toBeNull();
		expect(toCountryGroups(available, ["FR"])).toBeNull();
	});

	it("pins available countries once, in the given order", () => {
		const groups = toCountryGroups(available, ["US", "FR", "US", "AR"]);
		expect(groups?.map((group) => group.items.map((c) => c.iso2))).toEqual([
			["US", "AR"],
			["BR"],
		]);
	});
});

describe("isTooLong", () => {
	const us = getCountriesMap("en").get("US");
	if (!us) throw new Error("US metadata missing");

	it("detects national numbers beyond the country's longest length", () => {
		expect(isTooLong(us, "(202) 555-0123")).toBe(false);
		expect(isTooLong(us, "20255501234")).toBe(true);
		expect(isTooLong(us, "")).toBe(false);
	});

	it("checks international input against its own country", () => {
		expect(isTooLong(us, "+44 7400 123456")).toBe(false);
		expect(isTooLong(us, "+44 7400 1234567890")).toBe(true);
	});
});

describe("public utilities", () => {
	it("builds a value from an ISO2 code and named options", () => {
		const country = getCountriesMap().get("US");
		if (!country) throw new Error("US is missing");
		const formatted = PhoneFieldUtils.buildValue("US", "2015550123");
		expect(formatted.nationalNumber).toBe("(201) 555-0123");
		expect(PhoneFieldUtils.buildValue(country, "2015550123", true)).toEqual(
			formatted,
		);
		expect(
			PhoneFieldUtils.buildValue("US", "2015550123", { format: false })
				.nationalNumber,
		).toBe("2015550123");
		expect(() => PhoneFieldUtils.buildValue("ZZ" as never, "1")).toThrow();
	});

	it.each([
		["+12015550123", "US", "(201) 555-0123"],
		["+442079460018", "GB", "020 7946 0018"],
		["+390612345678", "IT", "06 1234 5678"],
		["+541123456789", "AR", "011 2345-6789"],
	] as const)("round-trips %s", (e164, countryIso2, nationalNumber) => {
		expect(PhoneFieldUtils.fromE164(e164)).toEqual({
			countryIso2,
			countryDialCode: e164.startsWith("+1") ? "+1" : e164.slice(0, 3),
			nationalNumber,
			e164,
			isValid: true,
		});
	});

	it("round-trips an example number of every country", () => {
		for (const code of PhoneFieldUtils.countries.keys()) {
			const example = PhoneFieldUtils.getExampleNumber(code, "international");
			if (!example) continue;
			const e164 = example.replace(/[^+\d]/g, "");
			const value = PhoneFieldUtils.fromE164(e164, { country: code });
			expect(value).toMatchObject({ countryIso2: code, e164, isValid: true });
		}
	});

	it("keeps an incomplete number and rejects other text", () => {
		expect(PhoneFieldUtils.fromE164("+1201555")).toMatchObject({
			countryIso2: "US",
			e164: "+1201555",
			isValid: false,
		});
		for (const text of ["", null, undefined, "2015550123", "hello", "+"]) {
			expect(PhoneFieldUtils.fromE164(text)).toBeUndefined();
		}
	});

	it("keeps the preferred country of a shared calling code", () => {
		expect(PhoneFieldUtils.fromE164("+12015550123", { country: "AR" })).toEqual(
			PhoneFieldUtils.fromE164("+12015550123"),
		);
	});

	it("reads non-ASCII digits", () => {
		for (const number of [
			"٠١٠٠١٢٣٤٥٦٧",
			"۰۱۰۰۱۲۳۴۵۶۷",
			"０１００１２３４５６７",
		]) {
			expect(PhoneFieldUtils.buildValue("EG", number)).toMatchObject({
				nationalNumber: "010 01234567",
				e164: "+201001234567",
				isValid: true,
			});
			expect(
				PhoneFieldUtils.isValid({ countryIso2: "EG", nationalNumber: number }),
			).toBe(true);
		}
	});
});
