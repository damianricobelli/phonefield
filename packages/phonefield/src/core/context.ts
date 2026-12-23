"use client";

import React from "react";
import type {
	PhoneFieldCountry,
	PhoneFieldCountryCode,
	PhoneFieldInputValue,
	PhoneFieldRejectDetails,
	PhoneFieldState,
	PhoneFieldValue,
} from "../types.js";
import type {
	PhoneFieldEditKind,
	PhoneFieldHistorySnapshot,
	PhoneFieldInputSelection,
} from "./history.js";

export type PhoneFieldCountryGroup = {
	readonly id: "preferred" | "all";
	readonly items: readonly PhoneFieldCountry[];
};

/** Stable while the user types, so the country picker does not re-render per keystroke. */
export type PhoneFieldCountryContextValue = {
	selectedCountry: PhoneFieldCountry;
	availableCountries: readonly PhoneFieldCountry[];
	/** Present only when `preferredCountries` pins countries to the top. */
	groups: readonly PhoneFieldCountryGroup[] | null;
	locale: string;
	disabled: boolean;
	readOnly: boolean;
	setCountry: (country: PhoneFieldCountry) => void;
	/** O(1) lookup in the available countries. */
	getCountry: (iso2: string) => PhoneFieldCountry | undefined;
	/**
	 * Focuses the phone input with the caret at the end. Returns `false` when
	 * no enabled input is mounted or focus did not move.
	 */
	focusInput: () => boolean;
};

/**
 * Field state and the ids that link Label, Description, and Error to the
 * input. Stable while the user types, unless a state flag changes.
 */
export type PhoneFieldStateContextValue = {
	state: PhoneFieldState;
	/** id of the phone input, used by Label. */
	controlId: string;
	setControlId: (id: string | undefined) => void;
	descriptionId: string | undefined;
	setDescriptionId: (id: string | undefined) => void;
	errorId: string | undefined;
	setErrorId: (id: string | undefined) => void;
	markTouched: () => void;
};

/** The value and editing actions. Changes on every keystroke; only Input reads it. */
export type PhoneFieldInputContextValue = {
	value: PhoneFieldValue;
	/** Holds the rendered `<input>` so Root can focus it. */
	inputRef: React.RefObject<HTMLInputElement | null>;
	setNumber: (
		number: string,
		editKind?: PhoneFieldEditKind,
		extension?: string,
	) => boolean;
	setValue: (value: PhoneFieldInputValue) => boolean;
	accepts: (number: string) => boolean;
	/** Reports an edit the user made that was not applied. */
	reject: (details: PhoneFieldRejectDetails) => void;
	/** Native validity message, or `undefined` when Root does not manage it. */
	validationMessage: string | undefined;
	/** Root's `form` prop, for the input's native validation. */
	form: string | undefined;
	formatOnType: boolean;
	rememberSelection: (selection: PhoneFieldInputSelection) => void;
	breakHistoryGroup: () => void;
	undo: () => PhoneFieldHistorySnapshot | undefined;
	redo: () => PhoneFieldHistorySnapshot | undefined;
};

export type PhoneFieldCountryLabels = {
	/** Search placeholder and accessible name. @default "Search country" */
	search?: string;
	/** Shown when the search has no matches. @default "No countries found" */
	empty?: React.ReactNode;
};

export const PhoneFieldCountryLabelsContext =
	React.createContext<PhoneFieldCountryLabels>({});

export const PhoneFieldCountryContext =
	React.createContext<PhoneFieldCountryContextValue | null>(null);
export const PhoneFieldStateContext =
	React.createContext<PhoneFieldStateContextValue | null>(null);
export const PhoneFieldInputContext =
	React.createContext<PhoneFieldInputContextValue | null>(null);

export function usePhoneFieldCountryContext(part = "PhoneField.Country") {
	const context = React.useContext(PhoneFieldCountryContext);
	if (!context) {
		throw new Error(`${part} must be used inside <PhoneField.Root>.`);
	}
	return context;
}

export function usePhoneFieldStateContext(part: string) {
	const context = React.useContext(PhoneFieldStateContext);
	if (!context) {
		throw new Error(`${part} must be used inside <PhoneField.Root>.`);
	}
	return context;
}

export function usePhoneFieldInputContext(part = "PhoneField.Input") {
	const context = React.useContext(PhoneFieldInputContext);
	if (!context) {
		throw new Error(`${part} must be used inside <PhoneField.Root>.`);
	}
	return context;
}

/** Country selection, for a custom picker. */
export type UsePhoneFieldCountryReturnValue = {
	country: PhoneFieldCountry;
	countries: readonly PhoneFieldCountry[];
	/** Select a country by ISO2 code. Unknown or unavailable codes are ignored. */
	setCountry: (country: PhoneFieldCountryCode | (string & {})) => void;
	/**
	 * Focus the phone input with the caret at the end, e.g. after a custom
	 * picker closes. Returns `false` when no enabled input is mounted.
	 */
	focusInput: () => boolean;
};

/** Everything a custom part needs: the value, field state, countries, and setters. */
export type UsePhoneFieldReturnValue = UsePhoneFieldCountryReturnValue & {
	value: PhoneFieldValue;
	state: PhoneFieldState;
	/**
	 * Replace the number as if the user typed it. National or `+` international
	 * text. Returns `false` when the number is too long and was not applied.
	 */
	setNumber: (number: string) => boolean;
	/**
	 * Replace the country and number in one change. Returns `false`, changing
	 * nothing, when the country is unavailable or the number is too long.
	 */
	setValue: (value: PhoneFieldInputValue) => boolean;
};

function useCountrySelection(caller: string): UsePhoneFieldCountryReturnValue {
	const {
		availableCountries,
		selectedCountry,
		setCountry,
		getCountry,
		focusInput,
	} = usePhoneFieldCountryContext(caller);
	const selectCountry = React.useCallback(
		(iso2: string) => {
			const next = getCountry(iso2);
			if (next) setCountry(next);
		},
		[getCountry, setCountry],
	);
	return React.useMemo(
		() => ({
			country: selectedCountry,
			countries: availableCountries,
			setCountry: selectCountry,
			focusInput,
		}),
		[availableCountries, focusInput, selectCountry, selectedCountry],
	);
}

/**
 * The country half of `usePhoneField()`. Components that use it do not
 * re-render while the user types, which suits a native `<select>` or a drawer.
 */
export function usePhoneFieldCountry(): UsePhoneFieldCountryReturnValue {
	return useCountrySelection("usePhoneFieldCountry()");
}

/**
 * Read and drive the nearest `PhoneField.Root` from a custom part, such as a
 * native `<select>`, a drawer, or a validation message.
 */
export function usePhoneField(): UsePhoneFieldReturnValue {
	const selection = useCountrySelection("usePhoneField()");
	const { state } = usePhoneFieldStateContext("usePhoneField()");
	const {
		setNumber: setInputNumber,
		setValue,
		value,
	} = usePhoneFieldInputContext("usePhoneField()");
	// Actions keep their identity while the user types, so they are safe in
	// effect dependencies and memoized children.
	const setNumber = React.useCallback(
		(number: string) => setInputNumber(number, "replace"),
		[setInputNumber],
	);

	return React.useMemo(
		() => ({ ...selection, value, state, setNumber, setValue }),
		[selection, setNumber, setValue, state, value],
	);
}
