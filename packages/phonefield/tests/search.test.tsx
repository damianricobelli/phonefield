// @vitest-environment jsdom

import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import * as BaseUI from "../src/base-ui/index.js";
import { searchCountries } from "../src/core/country.js";
import * as Radix from "../src/radix/index.js";
import * as ReactAria from "../src/react-aria/index.js";
import { getCountriesMap, toCountryGroups } from "../src/utils.js";

afterEach(cleanup);

function search(query: string, locale = "en") {
	const items = Array.from(getCountriesMap(locale).values());
	const groups = searchCountries([{ id: "all", items }], query, locale);
	return groups?.flatMap((group) => group.items.map(({ iso2 }) => iso2)) ?? [];
}

describe("searchCountries", () => {
	it.each([
		["us", "US"],
		["usa", "US"],
		["uk", "GB"],
		["england", "GB"],
		["holland", "NL"],
		["de", "DE"],
		["1", "US"],
		["+44", "GB"],
		["7", "RU"],
		["korea", "KP"],
		["united states", "US"],
	])("ranks %s with %s first", (query, first) => {
		expect(search(query)[0]).toBe(first);
	});

	it("keeps weaker matches after the best one", () => {
		expect(search("uk")).toEqual(["GB", "UA"]);
		expect(search("us")).toContain("AU");
		expect(search("zzz")).toEqual([]);
	});

	it("ignores case and accents in the field's locale", () => {
		expect(search("MEXICO", "es")[0]).toBe("MX");
		expect(search("alemania", "es")).toEqual(["DE"]);
	});

	it("puts the group with the best match first", () => {
		const groups = toCountryGroups(Array.from(getCountriesMap("en").values()), [
			"AU",
			"AR",
		]);
		const found = searchCountries(groups ?? [], "us", "en");
		expect(found?.map((group) => group.id)).toEqual(["all", "preferred"]);
		expect(found?.[0]?.items[0]?.iso2).toBe("US");
	});
});

const adapters = [
	{
		name: "base-ui",
		PhoneField: BaseUI.PhoneField,
		trigger: "combobox",
		search: "combobox",
	},
	{
		name: "radix",
		PhoneField: Radix.PhoneField as unknown as typeof BaseUI.PhoneField,
		trigger: "combobox",
		search: "combobox",
	},
	{
		name: "react-aria",
		PhoneField: ReactAria.PhoneField as unknown as typeof BaseUI.PhoneField,
		trigger: "button",
		search: "searchbox",
	},
];

async function flush() {
	await act(async () => {
		await new Promise((resolve) => setTimeout(resolve, 20));
	});
}

describe.each(adapters)("$name search", (adapter) => {
	const { PhoneField } = adapter;

	async function type(query: string) {
		fireEvent.click(screen.getByRole(adapter.trigger));
		await flush();
		const input = await screen.findByRole(adapter.search, {
			name: "Search country",
		});
		fireEvent(
			input,
			new InputEvent("beforeinput", {
				bubbles: true,
				inputType: "insertText",
				data: query,
			}),
		);
		// Some React Aria versions read `inputType` from this event instead.
		fireEvent.input(input, {
			target: { value: query },
			inputType: "insertText",
			data: query,
		});
		await flush();
		return input;
	}
	const visible = () =>
		screen
			.queryAllByRole("option")
			.map((option) => option.dataset.country)
			.filter(Boolean);

	it("highlights the best match, so Enter picks it", async () => {
		render(
			<PhoneField.Root defaultCountry="AR" countries={["AR", "AU", "AT", "US"]}>
				<PhoneField.Country />
				<PhoneField.Input aria-label="Phone number" />
			</PhoneField.Root>,
		);
		const input = await type("us");
		expect(visible()).toEqual(["US", "AU", "AT"]);
		fireEvent.keyDown(input, { key: "Enter" });
		await flush();
		expect(
			document.querySelector<HTMLElement>('[data-slot="phone-field"]')?.dataset
				.country,
		).toBe("US");
	});

	it("starts from the full list after closing", async () => {
		render(
			<PhoneField.Root countries={["US", "AR", "UY"]}>
				<PhoneField.Country />
				<PhoneField.Input aria-label="Phone number" />
			</PhoneField.Root>,
		);
		const input = await type("arg");
		expect(visible()).toEqual(["AR"]);
		fireEvent.keyDown(input, { key: "Enter" });
		await flush();
		fireEvent.click(screen.getByRole(adapter.trigger));
		await flush();
		expect(visible()).toEqual(["US", "AR", "UY"]);
	});

	it("accepts a custom filter and keeps the list order", async () => {
		render(
			<PhoneField.Root countries={["US", "AR", "UY"]}>
				<PhoneField.Country
					filter={(country, query) => country.iso2 !== query}
				/>
				<PhoneField.Input aria-label="Phone number" />
			</PhoneField.Root>,
		);
		await type("AR");
		expect(visible()).toEqual(["US", "UY"]);
	});
});

describe("react-aria list", () => {
	const { PhoneField } = ReactAria;
	const nativeOptions = () => document.querySelectorAll("select option").length;

	it("adds the countries once the field is used", () => {
		render(
			<PhoneField.Root>
				<PhoneField.Country />
				<PhoneField.Input aria-label="Phone number" />
			</PhoneField.Root>,
		);
		expect(nativeOptions()).toBeLessThan(3);
		act(() => screen.getByRole("textbox").focus());
		expect(nativeOptions()).toBeGreaterThan(200);
	});

	it("adds them right away for browser autofill", () => {
		render(
			<PhoneField.Root>
				<PhoneField.Country autoComplete="country" />
				<PhoneField.Input aria-label="Phone number" />
			</PhoneField.Root>,
		);
		expect(nativeOptions()).toBeGreaterThan(200);
	});
});
