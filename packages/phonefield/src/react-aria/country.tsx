"use client";

import React from "react";
import { Autocomplete } from "react-aria-components/Autocomplete";
import { Button, ButtonContext } from "react-aria-components/Button";
import { Input } from "react-aria-components/Input";
import {
	Collection,
	type Key,
	ListBox,
	ListBoxItem,
	ListBoxSection,
} from "react-aria-components/ListBox";
import { Popover } from "react-aria-components/Popover";
import { SearchField } from "react-aria-components/SearchField";
import { Select, SelectValue } from "react-aria-components/Select";
import { SelectionIndicator } from "react-aria-components/SelectionIndicator";
import { useSlottedContext } from "react-aria-components/slots";
import { useIsomorphicLayoutEffect, withRef } from "../core/compat.js";
import {
	type PhoneFieldCountryGroup,
	PhoneFieldCountryLabelsContext,
	usePhoneFieldCountryContext,
	usePhoneFieldStateContext,
} from "../core/context.js";
import {
	CheckIcon,
	ChevronUpDownIcon,
	EMPTY_LABELS,
	getCountryItemText,
	getCountryTriggerLabel,
	getCountryValueText,
	type PhoneFieldCountryFilter,
	useCountryGroups,
	useCountryLabels,
	useCountrySearch,
} from "../core/country.js";
import type { PhoneFieldCountry } from "../types.js";
import { defaultCountrySearchText } from "../utils.js";
import type * as PhoneField from "./types.js";

function DefaultCountryAnatomy() {
	return (
		<>
			<CountryTrigger />
			<CountryPopover>
				<CountrySearch />
				<CountryList />
			</CountryPopover>
		</>
	);
}

type AriaCountryContextValue = {
	open: boolean;
	/** The list has every country. Until then it stays empty; see CountryList. */
	loaded: boolean;
	query: string;
	setQuery: (query: string) => void;
	/** Every country, best matches first while searching. */
	groups: readonly PhoneFieldCountryGroup[];
	/** ISO2 codes that match the search, or `null` when there is no search. */
	matches: ReadonlySet<string> | null;
};

const AriaCountryContext = React.createContext<AriaCountryContextValue | null>(
	null,
);

function useAriaCountry(part: string) {
	const context = React.useContext(AriaCountryContext);
	if (!context) {
		throw new Error(`${part} must be used inside <PhoneField.Country>.`);
	}
	return context;
}

function subscribeToNothing() {
	return () => {};
}

/** False on the server and during hydration, true afterwards. */
function useIsHydrated() {
	return React.useSyncExternalStore(
		subscribeToNothing,
		() => true,
		() => false,
	);
}

/**
 * Puts the matches first, best match on top, and keeps the rest after them.
 * Autocomplete hides what does not match; removing it would also remove the
 * selected country from Select's collection.
 */
function orderByMatch(
	groups: readonly PhoneFieldCountryGroup[],
	results: readonly PhoneFieldCountryGroup[],
	matches: ReadonlySet<string>,
) {
	const ordered = results.map(({ id, items }) => ({
		id,
		items: [
			...items,
			...(groups.find((group) => group.id === id)?.items ?? []).filter(
				(country) => !matches.has(country.iso2),
			),
		],
	}));
	const found = new Set(results.map((group) => group.id));
	return [...ordered, ...groups.filter((group) => !found.has(group.id))];
}

/**
 * Search and loading state, above Select so that neither typing in the search
 * nor a change of field state re-renders Select itself.
 */
function CountryListProvider({
	open,
	eager,
	filter,
	children,
}: {
	open: boolean;
	eager: boolean;
	filter: PhoneFieldCountryFilter | undefined;
	children: React.ReactNode;
}) {
	const { state } = usePhoneFieldStateContext("PhoneField.Country");
	const hydrated = useIsHydrated();
	const [used, setUsed] = React.useState(false);
	const isUsed = used || open || state.focused;
	if (isUsed && !used) setUsed(true);

	const [query, setQuery] = React.useState("");
	const allGroups = useCountryGroups();
	const results = useCountrySearch(query, filter);
	const value = React.useMemo<AriaCountryContextValue>(() => {
		const matches =
			results &&
			new Set<string>(
				results.flatMap((group) => group.items.map(({ iso2 }) => iso2)),
			);
		return {
			open,
			loaded: hydrated && (eager || isUsed),
			query,
			setQuery,
			groups:
				results && matches
					? orderByMatch(allGroups, results, matches)
					: allGroups,
			matches,
		};
	}, [allGroups, eager, hydrated, isUsed, open, query, results]);
	return (
		<AriaCountryContext.Provider value={value}>
			{children}
		</AriaCountryContext.Provider>
	);
}

const DISPLAY_CONTENTS = { display: "contents" } as const;

function CountryComponent({
	children,
	labels,
	isDisabled,
	focusInputOnSelect = true,
	onOpenChange,
	filter,
	...props
}: PhoneField.CountryProps) {
	const {
		selectedCountry,
		disabled,
		readOnly,
		setCountry,
		getCountry,
		focusInput,
	} = usePhoneFieldCountryContext();
	const hasLabel =
		props["aria-label"] !== undefined || props["aria-labelledby"] !== undefined;
	const [uncontrolledOpen, setUncontrolledOpen] = React.useState(
		props.defaultOpen ?? false,
	);
	const focusInputOnCloseRef = React.useRef(false);
	const frameRef = React.useRef(0);
	React.useEffect(() => () => cancelAnimationFrame(frameRef.current), []);

	const select = (
		<Select<PhoneFieldCountry>
			aria-label={
				hasLabel ? undefined : getCountryTriggerLabel(selectedCountry)
			}
			// Select wraps its button in a <div>. Unless you style that wrapper,
			// let the trigger sit directly in Group's layout, like the other adapters.
			style={
				props.className === undefined && props.style === undefined
					? DISPLAY_CONTENTS
					: undefined
			}
			data-slot="phone-field-country"
			// The list can still be empty when a click opens the picker without
			// focusing the trigger first, as screen readers do.
			allowsEmptyCollection
			{...props}
			isDisabled={disabled || isDisabled}
			// Root always resolves the selection from the available countries.
			value={selectedCountry.iso2}
			onChange={(key: Key | null) => {
				const next = key == null ? undefined : getCountry(String(key));
				if (!next || readOnly) return;
				setCountry(next);
				// Typeahead on the closed trigger also selects; the next open resets this.
				focusInputOnCloseRef.current = focusInputOnSelect;
			}}
			onOpenChange={(isOpen) => {
				setUncontrolledOpen(isOpen);
				onOpenChange?.(isOpen);
				const picked = !isOpen && focusInputOnCloseRef.current;
				focusInputOnCloseRef.current = false;
				if (!picked) return;
				// React Aria restores focus to the trigger once the popover unmounts,
				// unless focus has already moved elsewhere. Move it on the next frame,
				// after the close commits and focus containment has been released.
				cancelAnimationFrame(frameRef.current);
				frameRef.current = requestAnimationFrame(() => {
					focusInput();
				});
			}}
			data-readonly={readOnly || undefined}
		>
			<PhoneFieldCountryLabelsContext.Provider value={labels ?? EMPTY_LABELS}>
				{children ?? <DefaultCountryAnatomy />}
			</PhoneFieldCountryLabelsContext.Provider>
		</Select>
	);
	return (
		<CountryListProvider
			open={props.isOpen ?? uncontrolledOpen}
			// Browsers fill the hidden <select> without focusing the field.
			eager={props.autoComplete !== undefined}
			filter={filter}
		>
			{select}
		</CountryListProvider>
	);
}

/**
 * Country picker state, built on React Aria's Select. Without children it
 * renders a complete, unstyled picker; compose the `Country*` parts to customize it.
 */
export const Country = React.memo(CountryComponent);
/** Country descriptor: iso2, name, dialCode, flag. */
export type Country = PhoneField.Country;

/** Button that opens the picker. Defaults to the selected flag, dial code, and an icon. */
export const CountryTrigger = withRef(function CountryTrigger({
	children,
	...props
}: PhoneField.CountryTriggerProps) {
	// Select labels the button with its value plus the Select's label. Name it
	// by the Select label (the selected country) alone, like a native picker.
	const button = useSlottedContext(ButtonContext);
	const labelledBy =
		props["aria-labelledby"] ?? (button as { id?: string } | null)?.id;
	return (
		<Button
			data-slot="phone-field-country-trigger"
			{...props}
			aria-labelledby={labelledBy}
		>
			{children ?? (
				<>
					<CountryValue />
					<CountryIcon />
				</>
			)}
		</Button>
	);
});

/** Selected country text. Pass a function child to render it yourself. */
export const CountryValue = withRef(function CountryValue({
	children,
	...props
}: PhoneField.CountryValueProps) {
	const { selectedCountry } = usePhoneFieldCountryContext(
		"PhoneField.CountryValue",
	);
	return (
		<SelectValue<PhoneFieldCountry>
			// SelectValue wraps the value in a <span>. Unless you style it, let its
			// content sit directly in the trigger's layout, like the other adapters.
			style={
				props.className === undefined && props.style === undefined
					? DISPLAY_CONTENTS
					: undefined
			}
			data-slot="phone-field-country-value"
			{...props}
		>
			{typeof children === "function"
				? children(selectedCountry)
				: (children ?? getCountryValueText(selectedCountry))}
		</SelectValue>
	);
});

/** Decorative trigger icon. Defaults to an up/down chevron. */
export const CountryIcon = withRef(function CountryIcon({
	children,
	...props
}: PhoneField.CountryIconProps) {
	return (
		<span aria-hidden="true" data-slot="phone-field-country-icon" {...props}>
			{children ?? <ChevronUpDownIcon />}
		</span>
	);
});

/**
 * Popover with a search Autocomplete. Defaults to `placement="bottom start"`
 * and `offset={4}`; it is portaled and positioned by React Aria.
 */
export const CountryPopover = withRef(function CountryPopover({
	children,
	...props
}: PhoneField.CountryPopoverProps) {
	return (
		<Popover offset={4} data-slot="phone-field-country-popover" {...props}>
			{(renderProps) => (
				<CountryAutocomplete>
					{typeof children === "function" ? children(renderProps) : children}
				</CountryAutocomplete>
			)}
		</Popover>
	);
});

function CountryAutocomplete({ children }: { children: React.ReactNode }) {
	const { query, setQuery, groups, matches } = useAriaCountry(
		"PhoneField.CountryPopover",
	);
	// The search starts empty each time the popover opens.
	React.useEffect(() => () => setQuery(""), [setQuery]);
	// The filter applies one pass before the list shows its new order, and
	// Autocomplete highlights the first item as soon as there is one. When that
	// would not be the best match, show nothing for that pass; it is never painted.
	const [shownGroups, setShownGroups] = React.useState(groups);
	useIsomorphicLayoutEffect(() => {
		setShownGroups(groups);
	}, [groups]);
	const highlightsBestMatch =
		!matches ||
		shownGroups === groups ||
		groups[0]?.items[0] ===
			shownGroups
				.flatMap((group) => group.items)
				.find((country) => matches.has(country.iso2));
	return (
		<Autocomplete
			inputValue={query}
			onInputChange={setQuery}
			filter={(_textValue, _inputValue, node) =>
				!matches || (highlightsBestMatch && matches.has(String(node.key)))
			}
		>
			{children}
		</Autocomplete>
	);
}

/**
 * Search field that filters by name, ISO2 code, or dial code. Focused when
 * the picker opens. Pass a `CountrySearchInput` (or any React Aria `Input`)
 * as children to style the input.
 */
export const CountrySearch = withRef(function CountrySearch({
	children,
	...props
}: PhoneField.CountrySearchProps) {
	const labels = useCountryLabels();
	return (
		<SearchField
			autoFocus
			aria-label={props["aria-labelledby"] ? undefined : labels.search}
			data-slot="phone-field-country-search-field"
			{...props}
		>
			{children ?? <CountrySearchInput />}
		</SearchField>
	);
});

/** Input of `CountrySearch`. Defaults its placeholder to `labels.search`. */
export const CountrySearchInput = withRef(function CountrySearchInput({
	placeholder,
	...props
}: PhoneField.CountrySearchInputProps) {
	const labels = useCountryLabels();
	return (
		<Input
			placeholder={placeholder ?? labels.search}
			data-slot="phone-field-country-search"
			{...props}
		/>
	);
});

/** Shown when the search has no matches. Render it from `CountryList`'s `renderEmptyState`. */
export const CountryEmpty = withRef(function CountryEmpty({
	children,
	...props
}: PhoneField.CountryEmptyProps) {
	const labels = useCountryLabels();
	return (
		<div data-slot="phone-field-country-empty" {...props}>
			{children ?? labels.empty}
		</div>
	);
});

const NO_ITEMS: readonly PhoneFieldCountry[] = [];

function renderDefaultEmptyState() {
	return <CountryEmpty />;
}

/**
 * Filtered country list. Pass a function child to render each country; keys
 * are handled for you. With `preferredCountries`, pinned countries render in
 * a separate `data-slot="phone-field-country-group"` section with `data-preferred`.
 */
export const CountryList = withRef(function CountryList({
	children,
	renderEmptyState = renderDefaultEmptyState,
	...props
}: PhoneField.CountryListProps) {
	const { groups: pinned } = usePhoneFieldCountryContext(
		"PhoneField.CountryList",
	);
	const { groups, loaded, open } = useAriaCountry("PhoneField.CountryList");
	// Select keeps every item in a hidden native <select>, even while closed.
	// Add them once the field is used: focus always comes before opening the
	// picker or typing on the trigger. This also keeps SSR stable, because
	// country names come from Intl.DisplayNames and differ between Node and
	// browsers.
	const isGrouped = pinned !== null && loaded;

	// An inline function child changes on every parent render and would rebuild
	// each item. While closed nobody sees them, so keep the last ones.
	const [renderedChildren, setRenderedChildren] = React.useState(
		() => children,
	);
	if (open && renderedChildren !== children) {
		setRenderedChildren(() => children);
	}
	const itemChildren = open ? children : renderedChildren;
	const dependencies = [itemChildren, ...(props.dependencies ?? [])];
	const renderCountry = (country: PhoneFieldCountry) =>
		itemChildren ? itemChildren(country) : <CountryItem country={country} />;

	if (isGrouped) {
		return (
			<ListBox<PhoneFieldCountryGroup>
				data-slot="phone-field-country-list"
				{...props}
				items={groups}
				dependencies={dependencies}
				renderEmptyState={renderEmptyState}
			>
				{(group) => (
					<ListBoxSection
						id={group.id}
						data-slot="phone-field-country-group"
						data-preferred={group.id === "preferred" ? "" : undefined}
					>
						<Collection items={group.items} dependencies={dependencies}>
							{renderCountry}
						</Collection>
					</ListBoxSection>
				)}
			</ListBox>
		);
	}

	return (
		<ListBox<PhoneFieldCountry>
			data-slot="phone-field-country-list"
			{...props}
			items={loaded ? groups[0]?.items : NO_ITEMS}
			dependencies={dependencies}
			renderEmptyState={renderEmptyState}
		>
			{renderCountry}
		</ListBox>
	);
});

/** One selectable country. Defaults to flag, name, and dial code. */
export const CountryItem = withRef(function CountryItem({
	country,
	children,
	textValue,
	...props
}: PhoneField.CountryItemProps) {
	return (
		<ListBoxItem<PhoneFieldCountry>
			data-slot="phone-field-country-item"
			{...props}
			id={country.iso2}
			value={country}
			textValue={textValue ?? defaultCountrySearchText(country)}
			data-country={country.iso2}
		>
			{children ?? getCountryItemText(country)}
		</ListBoxItem>
	);
});

/** Rendered inside an item only while it is selected. Defaults to a check mark. */
export const CountryItemIndicator = withRef(function CountryItemIndicator({
	children,
	...props
}: PhoneField.CountryItemIndicatorProps) {
	return (
		<SelectionIndicator
			data-slot="phone-field-country-item-indicator"
			{...props}
		>
			{children ?? <CheckIcon />}
		</SelectionIndicator>
	);
});
