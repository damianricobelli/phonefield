import React from "react";
import type { PhoneFieldCountry } from "../types.js";
import { defaultCountrySearchText, isMainCountry } from "../utils.js";
import {
	type PhoneFieldCountryGroup,
	PhoneFieldCountryLabelsContext,
	usePhoneFieldCountryContext,
} from "./context.js";

export const DEFAULT_SEARCH_LABEL = "Search country";
export const DEFAULT_EMPTY_LABEL = "No countries found";
export const EMPTY_LABELS = {};

/** Accessible name for a trigger that shows only the flag and dial code. */
export function getCountryTriggerLabel(country: PhoneFieldCountry) {
	return `${country.name} (${country.dialCode})`;
}

/** Default trigger content: flag and dial code. */
export function getCountryValueText(country: PhoneFieldCountry) {
	return `${country.flag ?? ""} ${country.dialCode}`.trim();
}

/** Default item content: flag, name, and dial code. */
export function getCountryItemText(country: PhoneFieldCountry) {
	return `${country.flag ? `${country.flag} ` : ""}${country.name} (${country.dialCode})`;
}

/** An id usually means a `<label htmlFor>` names the trigger; keep that label. */
export function hasExplicitLabel(props: {
	id?: string;
	"aria-label"?: string;
	"aria-labelledby"?: string;
}) {
	return (
		props["aria-label"] !== undefined ||
		props["aria-labelledby"] !== undefined ||
		props.id !== undefined
	);
}

/** Search copy, honoring `Country`'s `labels`. */
export function useCountryLabels() {
	const labels = React.useContext(PhoneFieldCountryLabelsContext);
	return {
		search: labels.search ?? DEFAULT_SEARCH_LABEL,
		empty: labels.empty ?? DEFAULT_EMPTY_LABEL,
	};
}

/**
 * Locale-aware substring matcher used by every adapter: ignores case and
 * accents, so "peru" finds "Perú" and "+54" finds Argentina.
 */
export function createCountryMatcher(locale: string) {
	const collator = new Intl.Collator(locale, {
		usage: "search",
		sensitivity: "base",
	});
	return (text: string, query: string) => {
		const needle = query.trim().normalize("NFC");
		if (!needle) return true;
		const haystack = text.normalize("NFC");
		const length = needle.length;
		for (let start = 0; start + length <= haystack.length; start++) {
			if (
				collator.compare(needle, haystack.slice(start, start + length)) === 0
			) {
				return true;
			}
		}
		return false;
	};
}

/** Decides whether a country stays in the list for a non-empty search. */
export type PhoneFieldCountryFilter = (
	country: PhoneFieldCountry,
	query: string,
) => boolean;

/** Common names that neither the localized name nor the ISO2 code contain. */
const COUNTRY_ALIASES: Partial<
	Record<PhoneFieldCountry["iso2"], readonly string[]>
> = {
	AE: ["UAE", "Emirates"],
	CD: ["DRC", "Zaire"],
	CI: ["Ivory Coast"],
	CV: ["Cape Verde"],
	CZ: ["Czech Republic"],
	GB: [
		"UK",
		"Great Britain",
		"Britain",
		"England",
		"Scotland",
		"Wales",
		"Northern Ireland",
	],
	KR: ["Republic of Korea"],
	MK: ["Macedonia"],
	MM: ["Burma"],
	NL: ["Holland"],
	SZ: ["Swaziland"],
	TL: ["East Timor"],
	TR: ["Turkey"],
	US: ["USA", "America"],
	VA: ["Holy See"],
};

const NO_MATCH = Number.POSITIVE_INFINITY;

/**
 * Scores a country for a search; lower is better and `NO_MATCH` hides it. An
 * exact code or alias comes first ("us" is the United States, not Australia),
 * then names that start with the text, then words that do, then any substring.
 */
function createCountryScorer(locale: string, query: string) {
	const collator = new Intl.Collator(locale, {
		usage: "search",
		sensitivity: "base",
	});
	const includes = createCountryMatcher(locale);
	const needle = query.trim().normalize("NFC");
	const equals = (text: string) => collator.compare(text, needle) === 0;
	const startsWith = (text: string) => equals(text.slice(0, needle.length));
	return (country: PhoneFieldCountry) => {
		const aliases = COUNTRY_ALIASES[country.iso2] ?? [];
		if (equals(country.iso2) || aliases.some(equals)) return 0;
		if (needle === country.dialCode || `+${needle}` === country.dialCode) {
			return isMainCountry(country) ? 0 : 1;
		}
		const name = country.name.normalize("NFC");
		if (startsWith(name)) return 2;
		if (
			aliases.some(startsWith) ||
			name.split(/[\s\-(]+/).some(startsWith) ||
			startsWith(country.dialCode) ||
			startsWith(country.dialCode.slice(1))
		) {
			return 3;
		}
		return includes(defaultCountrySearchText(country), needle) ? 4 : NO_MATCH;
	};
}

/**
 * Countries that match a search, best match first. A custom `filter` keeps the
 * list's own order. Groups with the best match come first, so the first item
 * is always the best one. Returns `null` when there is no search.
 */
export function searchCountries(
	groups: readonly PhoneFieldCountryGroup[],
	query: string,
	locale: string,
	filter?: PhoneFieldCountryFilter,
): readonly PhoneFieldCountryGroup[] | null {
	const trimmed = query.trim();
	if (!trimmed) return null;
	if (filter) {
		return groups
			.map(({ id, items }) => ({
				id,
				items: items.filter((country) => filter(country, trimmed)),
			}))
			.filter((group) => group.items.length > 0);
	}
	const score = createCountryScorer(locale, trimmed);
	return groups
		.map(({ id, items }) => {
			const matches = items
				.map((country) => ({ country, score: score(country) }))
				.filter((match) => match.score !== NO_MATCH)
				.sort((a, b) => a.score - b.score);
			return {
				id,
				items: matches.map((match) => match.country),
				best: matches[0]?.score ?? NO_MATCH,
			};
		})
		.filter((group) => group.items.length > 0)
		.sort((a, b) => a.best - b.best)
		.map(({ id, items }) => ({ id, items }));
}

/** The list as groups, whether or not `preferredCountries` pins any. */
export function useCountryGroups(): readonly PhoneFieldCountryGroup[] {
	const { groups, availableCountries } = usePhoneFieldCountryContext();
	return React.useMemo(
		() => groups ?? [{ id: "all" as const, items: availableCountries }],
		[availableCountries, groups],
	);
}

/** Results of `searchCountries` for the current field and search text. */
export function useCountrySearch(
	query: string,
	filter?: PhoneFieldCountryFilter,
) {
	const { locale } = usePhoneFieldCountryContext();
	const groups = useCountryGroups();
	return React.useMemo(
		() => searchCountries(groups, query, locale, filter),
		[filter, groups, locale, query],
	);
}

export function ChevronUpDownIcon(props: React.ComponentProps<"svg">) {
	return (
		<svg
			width="8"
			height="12"
			viewBox="0 0 8 12"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.5"
			aria-hidden="true"
			{...props}
		>
			<path d="M0.5 4.5L4 1.5L7.5 4.5" />
			<path d="M0.5 7.5L4 10.5L7.5 7.5" />
		</svg>
	);
}

export function CheckIcon(props: React.ComponentProps<"svg">) {
	return (
		<svg
			width="10"
			height="10"
			viewBox="0 0 10 10"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.5"
			aria-hidden="true"
			{...props}
		>
			<path d="M1 5.5L3.75 8L9 2" />
		</svg>
	);
}
