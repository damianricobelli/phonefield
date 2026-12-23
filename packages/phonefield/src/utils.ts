import {
	AsYouType,
	PhoneNumber as CorePhoneNumber,
	type CountryCode,
	getCountries,
	getCountryCallingCode,
	isSupportedCountry,
	parsePhoneNumberFromString,
	validatePhoneNumberLength,
} from "libphonenumber-js/core/es6";
// Phone metadata is only imported through this specifier, and every libphonenumber
// call receives it explicitly, so an app can alias this one module to a smaller,
// generated metadata file (see "Bundle size" in the README).
import metadata from "libphonenumber-js/min/metadata";
import type {
	PhoneFieldCountry,
	PhoneFieldCountryCode,
	PhoneFieldCountryMap,
	PhoneFieldFormValue,
	PhoneFieldInputValue,
	PhoneFieldLang,
	PhoneFieldParseOptions,
	PhoneFieldValue,
} from "./types.js";

function createRegionNames(locale: string) {
	if (typeof Intl === "undefined" || typeof Intl.DisplayNames === "undefined") {
		return null;
	}

	try {
		return new Intl.DisplayNames([locale], { type: "region" });
	} catch {
		return null;
	}
}

function createRegionCollator(locale: string) {
	if (typeof Intl === "undefined" || typeof Intl.Collator === "undefined") {
		return null;
	}

	try {
		return new Intl.Collator(locale);
	} catch {
		return null;
	}
}

const MAX_CACHED_LOCALES = 16;

/** Runtime-immutable map view. The entries are computed on first access. */
class ReadonlyMapView<K, V> implements ReadonlyMap<K, V> {
	readonly #load: () => ReadonlyMap<K, V>;
	#loaded: ReadonlyMap<K, V> | undefined;

	constructor(load: () => ReadonlyMap<K, V>) {
		this.#load = load;
	}

	get #map() {
		this.#loaded ??= this.#load();
		return this.#loaded;
	}

	get size() {
		return this.#map.size;
	}

	get(key: K) {
		return this.#map.get(key);
	}

	has(key: K) {
		return this.#map.has(key);
	}

	entries() {
		return this.#map.entries();
	}

	keys() {
		return this.#map.keys();
	}

	values() {
		return this.#map.values();
	}

	forEach(
		callback: (value: V, key: K, map: ReadonlyMap<K, V>) => void,
		thisArg?: unknown,
	) {
		for (const [key, value] of this.#map) {
			callback.call(thisArg, value, key, this);
		}
	}

	[Symbol.iterator]() {
		return this.#map[Symbol.iterator]();
	}
}

function toDialCode(iso2: CountryCode) {
	return `+${getCountryCallingCode(iso2, metadata)}`;
}

/** Whether the metadata includes this ISO2 code. Does not build country names. */
function isCountryCode(iso2: string): iso2 is CountryCode {
	return isSupportedCountry(iso2 as CountryCode, metadata);
}

/** Whether other countries that share this calling code defer to this one. */
export function isMainCountry(country: PhoneFieldCountry) {
	return getMainCountry(country.dialCode.slice(1)) === country.iso2;
}

/** The metadata lists the main country of a shared calling code first. */
function getMainCountry(callingCode: string): CountryCode | undefined {
	const codes = metadata.country_calling_codes as Record<
		string,
		CountryCode[] | undefined
	>;
	return codes[callingCode]?.[0];
}

function countryFlag(iso2: CountryCode) {
	return iso2
		.toUpperCase()
		.replace(/./g, (char) => String.fromCodePoint(char.charCodeAt(0) + 127397));
}

/**
 * Normalizes a BCP 47 locale (string or array) to a single canonical locale string. Returns `"en"` when missing or invalid.
 */
export function normalizeLang(lang?: PhoneFieldLang): string {
	if (!lang) {
		return "en";
	}

	try {
		return Intl.getCanonicalLocales(lang)[0] ?? "en";
	} catch {
		return "en";
	}
}

function buildCountriesMap(lang: string) {
	const regionNames = createRegionNames(lang) ?? createRegionNames("en");
	const collator = createRegionCollator(lang);
	const countries = getCountries(metadata)
		.map((iso2) =>
			Object.freeze({
				iso2,
				name: regionNames?.of(iso2) ?? iso2,
				dialCode: toDialCode(iso2),
				flag: countryFlag(iso2),
			}),
		)
		.sort((a, b) =>
			collator
				? collator.compare(a.name, b.name)
				: a.name.localeCompare(b.name, lang),
		);

	const countriesMap = new Map(
		countries.map((country) => [country.iso2, country]),
	);
	return new ReadonlyMapView<CountryCode, PhoneFieldCountry>(
		() => countriesMap,
	);
}

const countriesMapByLang = new Map<string, PhoneFieldCountryMap>();

/**
 * Returns a cached map of ISO2 → PhoneFieldCountry for the given locale. Used for country names and sorting.
 */
export function getCountriesMap(lang?: PhoneFieldLang) {
	const normalizedLang = normalizeLang(lang);
	const cached = countriesMapByLang.get(normalizedLang);
	if (cached) {
		countriesMapByLang.delete(normalizedLang);
		countriesMapByLang.set(normalizedLang, cached);
		return cached;
	}

	const countriesMap = buildCountriesMap(normalizedLang);
	if (countriesMapByLang.size >= MAX_CACHED_LOCALES) {
		const oldestLocale = countriesMapByLang.keys().next().value;
		if (oldestLocale) {
			countriesMapByLang.delete(oldestLocale);
		}
	}
	countriesMapByLang.set(normalizedLang, countriesMap);
	return countriesMap;
}

// libphonenumber's parser builds numbers for an explicit region with this
// constructor form; it is not part of the published typings.
type RegionPhoneNumberConstructor = new (
	country: CountryCode,
	nationalNumber: string,
	phoneMetadata: typeof metadata,
) => { isValid(): boolean; formatNational(): string };

function createRegionNumber(country: CountryCode, nationalNumber: string) {
	const RegionPhoneNumber =
		CorePhoneNumber as unknown as RegionPhoneNumberConstructor;
	return new RegionPhoneNumber(country, nationalNumber, metadata);
}

/**
 * Whether a national significant number is valid for this exact region.
 * Detection alone attributes numbers in shared plans (Åland, Isle of Man,
 * Christmas Island, Vatican City…) to the main country, which would make
 * correct numbers for those territories impossible to validate.
 */
export function isValidForCountry(
	country: CountryCode,
	nationalNumber: string,
) {
	if (!nationalNumber) return false;
	try {
		return createRegionNumber(country, nationalNumber).isValid();
	} catch {
		return false;
	}
}

/** Default country code used when none is specified (e.g. "US"). */
export const DEFAULT_COUNTRY: CountryCode = "US";

/** Returns the default countries map for locale "en". */
export function getDefaultCountriesMap() {
	return getCountriesMap("en");
}

/** The "en" countries map, built the first time it is read. */
export function createLazyCountriesMap(): PhoneFieldCountryMap {
	return new ReadonlyMapView(getDefaultCountriesMap);
}

/**
 * Converts the digits people type in Arabic, Persian, Urdu, and full-width
 * layouts to ASCII. Every character maps to one character, so indexes into the
 * original text stay valid.
 */
export function toAsciiDigits(value: string) {
	return value
		.replace(/[\u0660-\u0669\u06F0-\u06F9\uFF10-\uFF19]/g, (digit) =>
			// Each of these blocks starts at a multiple of 16.
			String(digit.charCodeAt(0) & 0xf),
		)
		.replace(/\uFF0B/g, "+");
}

/** Keeps only digits, converted to ASCII. */
export function onlyDigits(value: string) {
	return toAsciiDigits(value).replace(/\D+/g, "");
}

function parseNumber(value: string, options: PhoneFieldParseOptions) {
	return parsePhoneNumberFromString(value, options, metadata);
}

/**
 * Splits a trailing extension ("x123", "ext. 123", ";ext=123") from a phone
 * number. Returns the text unchanged when there is none.
 */
export function splitExtension(text: string, defaultCountry: CountryCode) {
	const ascii = toAsciiDigits(text);
	const extension = parseNumber(ascii.trim(), {
		defaultCountry,
		extract: false,
	})?.ext;
	if (!extension) return { number: text, extension: undefined };
	const number = ascii.replace(new RegExp(`\\D+${extension}\\D*$`), "");
	return { number, extension };
}

/** Parses a strict international input while preserving ordinary national input behavior. */
export function parseInternationalInput(value: string) {
	const trimmedValue = toAsciiDigits(value).trim();
	return trimmedValue.startsWith("+")
		? parseNumber(trimmedValue, { extract: false })
		: undefined;
}

/**
 * Filters a countries map to the given ISO2 codes, or returns all countries if none provided.
 * @throws If the resulting list is empty.
 */
export function toAvailableCountries(
	countriesMap: PhoneFieldCountryMap,
	countries?: readonly PhoneFieldCountryCode[],
) {
	if (!countries?.length) {
		const entries = Array.from(countriesMap.values());
		if (entries.length === 0) {
			throw new Error(
				"PhoneField.Root requires at least one valid country code.",
			);
		}
		return entries;
	}

	const selectedCodes = countries;
	const seen = new Set<CountryCode>();
	const entries: PhoneFieldCountry[] = [];

	for (const code of selectedCodes) {
		if (seen.has(code)) {
			continue;
		}
		seen.add(code);

		const country = countriesMap.get(code);
		if (country) {
			entries.push(country);
		}
	}

	if (entries.length === 0) {
		throw new Error(
			"PhoneField.Root requires at least one valid country code.",
		);
	}

	return entries;
}

/**
 * Splits countries into a pinned "preferred" group and the remaining "all" group.
 * Preferred countries keep the given order and are not repeated below.
 * Returns `null` when nothing is pinned.
 */
export function toCountryGroups(
	availableCountries: readonly PhoneFieldCountry[],
	preferredCountries?: readonly PhoneFieldCountryCode[],
) {
	if (!preferredCountries?.length) return null;

	const byCode = new Map(
		availableCountries.map((country) => [country.iso2, country]),
	);
	const preferred: PhoneFieldCountry[] = [];
	for (const code of new Set(preferredCountries)) {
		const country = byCode.get(code);
		if (country) preferred.push(country);
	}
	if (preferred.length === 0) return null;

	const pinned = new Set(preferred);
	return [
		{ id: "preferred" as const, items: preferred },
		{
			id: "all" as const,
			items: availableCountries.filter((country) => !pinned.has(country)),
		},
	];
}

/**
 * Whether a national or `+` international number has more digits than any
 * number in the given country can have.
 */
export function isTooLong(country: PhoneFieldCountry, rawNumber: string) {
	const trimmed = toAsciiDigits(rawNumber).trim();
	const digits = onlyDigits(trimmed);
	if (!digits) return false;
	try {
		return trimmed.startsWith("+")
			? validatePhoneNumberLength(`+${digits}`, metadata) === "TOO_LONG"
			: validatePhoneNumberLength(digits, country.iso2, metadata) ===
					"TOO_LONG";
	} catch {
		return false;
	}
}

/**
 * Resolves an ISO2 code to a country from the available list. Falls back to US if present, else first country.
 * @throws If availableCountries is empty.
 */
export function resolveCountry(
	availableCountries: readonly PhoneFieldCountry[],
	iso2?: CountryCode,
) {
	if (availableCountries.length === 0) {
		throw new Error("PhoneField.Root requires at least one available country.");
	}

	let fallbackCountry = availableCountries[0];

	for (const country of availableCountries) {
		if (country.iso2 === DEFAULT_COUNTRY) {
			fallbackCountry = country;
		}

		if (iso2 && country.iso2 === iso2) {
			return country;
		}
	}

	return fallbackCountry;
}

/**
 * Builds a PhoneFieldValue from country, raw national number string, and formatOnType flag.
 * When formatOnType is true, national number is formatted as-you-type.
 */
export function buildValue(
	country: Pick<PhoneFieldCountry, "iso2" | "dialCode">,
	rawNumber: string,
	formatOnType: boolean,
): PhoneFieldValue {
	const internationalNumber = parseInternationalInput(rawNumber);
	if (
		toAsciiDigits(rawNumber).trimStart().startsWith("+") &&
		internationalNumber?.country !== country.iso2
	) {
		return {
			countryIso2: country.iso2,
			countryDialCode: country.dialCode,
			nationalNumber: rawNumber,
			e164: null,
			isValid: false,
		};
	}
	const normalizedNumber =
		internationalNumber?.country === country.iso2
			? formatOnType
				? internationalNumber.formatNational()
				: internationalNumber.nationalNumber
			: rawNumber;
	const nationalDigits = onlyDigits(normalizedNumber);
	const formatter = new AsYouType(country.iso2, metadata);
	const formattedNumber = nationalDigits ? formatter.input(nationalDigits) : "";
	const nationalNumber = formatOnType ? formattedNumber : normalizedNumber;
	const countryDialCode = country.dialCode;
	const parsed = formatter.getNumber();

	return {
		countryIso2: country.iso2,
		countryDialCode,
		nationalNumber,
		e164: formatter.getNumberValue() ?? null,
		isValid:
			parsed !== undefined &&
			parsed.countryCallingCode === country.dialCode.slice(1) &&
			isValidForCountry(country.iso2, parsed.nationalNumber),
	};
}

/** `buildValue` for an ISO2 code. @throws If the metadata does not include it. */
export function buildValueForCode(
	iso2: CountryCode,
	rawNumber: string,
	formatOnType: boolean,
) {
	return buildValue(
		{ iso2, dialCode: toDialCode(iso2) },
		rawNumber,
		formatOnType,
	);
}

/**
 * Builds a value from a stored `+` international number. An incomplete number
 * keeps its digits under the main country of its calling code. Returns
 * `undefined` when the text is not an international number of a known country.
 */
export function valueFromE164(
	e164: string | null | undefined,
	preferredCountry?: CountryCode,
): PhoneFieldValue | undefined {
	const parsed = e164 ? parseInternationalInput(e164) : undefined;
	if (!parsed) return undefined;
	const { countryCallingCode, nationalNumber } = parsed;
	const isPreferred =
		preferredCountry !== undefined &&
		isCountryCode(preferredCountry) &&
		getCountryCallingCode(preferredCountry, metadata) === countryCallingCode &&
		(parsed.country === undefined ||
			isValidForCountry(preferredCountry, nationalNumber));
	const country = isPreferred
		? preferredCountry
		: (parsed.country ?? getMainCountry(countryCallingCode));
	if (!country || !isCountryCode(country)) return undefined;
	return buildValueForCode(
		country,
		createRegionNumber(country, nationalNumber).formatNational(),
		true,
	);
}

/** Default search text for a country (name, iso2, dialCode) used by the combobox. */
export function defaultCountrySearchText(country: PhoneFieldCountry) {
	return `${country.name} ${country.iso2} ${country.dialCode}`;
}

/**
 * Parses an E.164 string, or a value's `countryIso2` and `nationalNumber`, into a
 * libphonenumber PhoneNumber. Derived fields (`e164`, `isValid`) are ignored.
 * Use for formatNational(), formatInternational(), getURI(). Options.defaultCountry for national-number strings.
 */
export function parsePhoneField(
	value: string | PhoneFieldValue | PhoneFieldInputValue,
	options?: PhoneFieldParseOptions,
) {
	if (typeof value === "string") {
		return parseNumber(value, {
			defaultCountry: options?.defaultCountry,
			extract: options?.extract ?? false,
		});
	}

	if (!isCountryCode(value.countryIso2)) {
		return undefined;
	}

	return parseNumber(onlyDigits(value.nationalNumber), {
		defaultCountry: value.countryIso2,
		extract: false,
	});
}

/**
 * Returns whether the value is a valid phone number. Accepts an E.164 string, a
 * PhoneFieldValue, or just its source fields (`countryIso2`, `nationalNumber`),
 * and always revalidates them. Options.defaultCountry for national-number strings.
 */
export function isValidPhoneField(
	value: string | PhoneFieldValue | PhoneFieldInputValue,
	options?: PhoneFieldParseOptions,
) {
	const parsed = parsePhoneField(value, options);
	if (parsed?.isValid() !== true) return false;
	if (typeof value === "string") return true;
	return (
		parsed.countryCallingCode ===
			getCountryCallingCode(value.countryIso2, metadata) &&
		isValidForCountry(value.countryIso2, parsed.nationalNumber)
	);
}

/** Type guard: true if the value has the PhoneFieldValue shape. */
export function isPhoneFieldValue(value: unknown): value is PhoneFieldValue {
	if (!value || typeof value !== "object") {
		return false;
	}

	const candidate = value as Partial<PhoneFieldValue>;
	if (
		typeof candidate.countryIso2 !== "string" ||
		typeof candidate.countryDialCode !== "string" ||
		typeof candidate.nationalNumber !== "string" ||
		(typeof candidate.e164 !== "string" && candidate.e164 !== null) ||
		typeof candidate.isValid !== "boolean"
	) {
		return false;
	}

	if (!isCountryCode(candidate.countryIso2)) {
		return false;
	}

	const canonical = buildValueForCode(
		candidate.countryIso2,
		candidate.nationalNumber,
		false,
	);
	return (
		candidate.countryDialCode === canonical.countryDialCode &&
		candidate.e164 === canonical.e164 &&
		candidate.isValid === canonical.isValid
	);
}

/** Returns the minimal payload written to a hidden form control. */
export function toFormValue(value: PhoneFieldValue): PhoneFieldFormValue {
	return {
		countryIso2: value.countryIso2,
		nationalNumber: value.nationalNumber,
	};
}

const MAX_FORM_PHONE_LENGTH = 250;
const MAX_FORM_PAYLOAD_LENGTH = 1_000;

/**
 * Validates a minimal serialized form payload and rebuilds a canonical PhoneFieldValue.
 * Legacy full-value JSON is accepted, but client-supplied derived fields are ignored.
 */
export function fromFormData(formData: FormData, name: string) {
	const raw = formData.get(name);
	if (typeof raw !== "string" || raw.length > MAX_FORM_PAYLOAD_LENGTH) {
		return null;
	}
	// Root's formValue="e164" submits the plain number instead of JSON.
	if (raw.startsWith("+")) return valueFromE164(raw) ?? null;

	try {
		const parsed: unknown = JSON.parse(raw);
		if (!parsed || typeof parsed !== "object") {
			return null;
		}

		const candidate = parsed as Partial<PhoneFieldFormValue>;
		if (
			typeof candidate.countryIso2 !== "string" ||
			typeof candidate.nationalNumber !== "string" ||
			candidate.nationalNumber.length > MAX_FORM_PHONE_LENGTH
		) {
			return null;
		}

		return isCountryCode(candidate.countryIso2)
			? buildValueForCode(candidate.countryIso2, candidate.nationalNumber, true)
			: null;
	} catch {
		return null;
	}
}
