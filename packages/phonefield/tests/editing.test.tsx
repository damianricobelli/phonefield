// @vitest-environment jsdom

import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PhoneField, usePhoneField, usePhoneFieldCountry } from "../src";
import { fromE164, fromFormData } from "../src/public-utils";

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

type RootProps = Partial<PhoneField.RootProps>;

function Uncontrolled({ children, ...props }: RootProps) {
	return (
		<PhoneField.Root {...props}>
			<PhoneField.Input aria-label="Phone number" />
			{children}
		</PhoneField.Root>
	);
}

function Controlled({ defaultValue, ...props }: RootProps) {
	const [value, setValue] = React.useState(
		defaultValue ?? { countryIso2: "US" as const, nationalNumber: "" },
	);
	return <Uncontrolled {...props} value={value} onValueChange={setValue} />;
}

function getInput() {
	const input = screen.getByRole<HTMLInputElement>("textbox", {
		name: "Phone number",
	});
	input.focus();
	return input;
}

/** Edits the DOM the way a browser does: text and caret change, then `input`. */
async function edit(
	input: HTMLInputElement,
	caret: number,
	edit: { insert: string } | "backspace" | "delete",
) {
	input.setSelectionRange(caret, caret);
	const text = input.value;
	const key =
		edit === "backspace"
			? "Backspace"
			: edit === "delete"
				? "Delete"
				: edit.insert;
	await act(async () => {
		if (!fireEvent.keyDown(input, { key })) return;
		let next: string;
		let nextCaret = caret;
		if (edit === "backspace") {
			next = text.slice(0, caret - 1) + text.slice(caret);
			nextCaret = caret - 1;
		} else if (edit === "delete") {
			next = text.slice(0, caret) + text.slice(caret + 1);
		} else {
			next = text.slice(0, caret) + edit.insert + text.slice(caret);
			nextCaret = caret + edit.insert.length;
		}
		const setValue = Object.getOwnPropertyDescriptor(
			HTMLInputElement.prototype,
			"value",
		)?.set;
		setValue?.call(input, next);
		input.setSelectionRange(nextCaret, nextCaret);
		input.dispatchEvent(new Event("input", { bubbles: true }));
	});
}

/** The input's text with the caret drawn as `|`. */
function shown(input: HTMLInputElement) {
	const caret = input.selectionStart ?? 0;
	expect(input.selectionEnd).toBe(caret);
	return `${input.value.slice(0, caret)}|${input.value.slice(caret)}`;
}

describe.each([
	{ mode: "uncontrolled", Field: Uncontrolled },
	{ mode: "controlled", Field: Controlled },
])("caret while editing ($mode)", ({ Field }) => {
	const us = (nationalNumber: string) => ({
		countryIso2: "US" as const,
		nationalNumber,
	});

	it("stays after the digit before a deleted one", async () => {
		render(<Field defaultValue={us("2015550123")} />);
		const input = getInput();
		await edit(input, 8, "backspace");
		expect(shown(input)).toBe("(201) 5|50-123");
	});

	it("stays after an inserted digit when separators move", async () => {
		render(<Field defaultValue={us("20155501")} />);
		const input = getInput();
		await edit(input, 2, { insert: "9" });
		expect(shown(input)).toBe("(29|0) 155-501");
	});

	it("stays at the end while typing at the end", async () => {
		render(<Field defaultValue={us("201555")} />);
		const input = getInput();
		await edit(input, input.value.length, { insert: "0" });
		expect(shown(input)).toBe("(201) 555-0|");
	});

	it("stays before the next digit after a forward deletion", async () => {
		render(<Field defaultValue={us("2015550123")} />);
		const input = getInput();
		await edit(input, 6, "delete");
		expect(shown(input)).toBe("(201) |550-123");
	});

	it("deletes the digit next to a separator in both directions", async () => {
		render(<Field defaultValue={us("2015550123")} />);
		const input = getInput();
		await edit(input, 6, "backspace");
		expect(shown(input)).toBe("(20|5) 550-123");
		await edit(input, 4, "delete");
		expect(shown(input)).toBe("(205) |501-23");
	});

	it("does not move when the typed character is ignored", async () => {
		render(<Field defaultValue={us("2015550123")} limitMaxLength={false} />);
		const input = getInput();
		await edit(input, 8, { insert: "a" });
		expect(shown(input)).toBe("(201) 55|5-0123");
	});

	it("does not move when the typed digit is rejected", async () => {
		render(<Field defaultValue={us("2015550123")} />);
		const input = getInput();
		await edit(input, 8, { insert: "4" });
		expect(shown(input)).toBe("(201) 55|5-0123");
	});

	it("is left alone without formatting", async () => {
		render(<Field defaultValue={us("201-555")} formatOnType={false} />);
		const input = getInput();
		await edit(input, 3, "delete");
		expect(shown(input)).toBe("201|555");
	});
});

function Actions({ run }: { run: (field: Field) => void }) {
	const field = usePhoneField();
	return (
		<button type="button" onClick={() => run(field)}>
			Run
		</button>
	);
}
type Field = ReturnType<typeof usePhoneField>;

function NativeCountry({ onRender }: { onRender: () => void }) {
	const { country, setCountry } = usePhoneFieldCountry();
	onRender();
	return (
		<button type="button" onClick={() => setCountry("AR")}>
			{country.iso2}
		</button>
	);
}

const MemoizedCountry = React.memo(NativeCountry);

describe("actions", () => {
	it.each([
		{ mode: "uncontrolled", Field: Uncontrolled },
		{ mode: "controlled", Field: Controlled },
	])("composes setCountry and setNumber in one event ($mode)", ({ Field }) => {
		render(
			<Field name="phone">
				<Actions
					run={({ setCountry, setNumber }) => {
						setCountry("AR");
						setNumber("1123456789");
					}}
				/>
			</Field>,
		);
		fireEvent.click(screen.getByRole("button"));
		const hidden =
			document.querySelector<HTMLInputElement>("input[type=hidden]");
		expect(JSON.parse(hidden?.value ?? "")).toEqual({
			countryIso2: "AR",
			nationalNumber: "11 2345-6789",
		});
	});

	it("drops both changes when a controlled parent rejects them", () => {
		const onValueChange = vi.fn();
		render(
			<Uncontrolled
				value={{ countryIso2: "US", nationalNumber: "" }}
				onValueChange={onValueChange}
			>
				<Actions run={({ setNumber }) => setNumber("5")} />
				<Actions run={({ setCountry }) => setCountry("AR")} />
			</Uncontrolled>,
		);
		const [setNumber, setCountry] = screen.getAllByRole("button");
		fireEvent.click(setNumber as HTMLElement);
		fireEvent.click(setCountry as HTMLElement);
		expect(onValueChange).toHaveBeenLastCalledWith(
			expect.objectContaining({ countryIso2: "AR", nationalNumber: "" }),
			{ reason: "country" },
		);
	});

	it("replaces country and number in one change with setValue", () => {
		const onValueChange = vi.fn();
		const results: boolean[] = [];
		render(
			<Uncontrolled countries={["US", "AR"]} onValueChange={onValueChange}>
				<Actions
					run={({ setValue }) => {
						results.push(
							setValue({ countryIso2: "GB", nationalNumber: "2079460018" }),
							setValue({ countryIso2: "US", nationalNumber: "20155501234567" }),
							setValue({ countryIso2: "AR", nationalNumber: "1123456789" }),
						);
					}}
				/>
			</Uncontrolled>,
		);
		fireEvent.click(screen.getByRole("button"));
		expect(results).toEqual([false, false, true]);
		expect(onValueChange).toHaveBeenCalledTimes(1);
		expect(onValueChange).toHaveBeenCalledWith(
			expect.objectContaining({ countryIso2: "AR", e164: "+541123456789" }),
			{ reason: "input" },
		);
	});

	it("does not re-render usePhoneFieldCountry while typing", async () => {
		const onRender = vi.fn();
		render(
			<Uncontrolled>
				<MemoizedCountry onRender={onRender} />
			</Uncontrolled>,
		);
		const input = getInput();
		const before = onRender.mock.calls.length;
		await edit(input, 0, { insert: "2" });
		await edit(input, input.value.length, { insert: "0" });
		expect(onRender).toHaveBeenCalledTimes(before);
		fireEvent.click(screen.getByRole("button", { name: "US" }));
		expect(screen.getByRole("button", { name: "AR" })).toBeTruthy();
	});
});

describe("other digits", () => {
	it("formats Arabic digits and keeps the caret", async () => {
		render(<Uncontrolled defaultCountry="EG" name="phone" />);
		const input = getInput();
		for (const digit of "٠١٠٠١٢٣٤٥٦٧") {
			await edit(input, input.value.length, { insert: digit });
		}
		expect(shown(input)).toBe("010 01234567|");
	});
});

describe("rejected edits", () => {
	function paste(input: HTMLInputElement, text: string) {
		return fireEvent.paste(input, { clipboardData: { getData: () => text } });
	}

	it("reports text that is too long", async () => {
		const onReject = vi.fn();
		render(
			<Uncontrolled
				defaultValue={{ countryIso2: "US", nationalNumber: "2015550123" }}
				onReject={onReject}
			/>,
		);
		const input = getInput();
		await edit(input, input.value.length, { insert: "4" });
		expect(onReject).toHaveBeenCalledTimes(1);
		expect(onReject).toHaveBeenLastCalledWith({
			reason: "too-long",
			source: "input",
			number: "(201) 555-01234",
		});
		input.setSelectionRange(14, 14);
		expect(paste(input, "999")).toBe(false);
		expect(onReject).toHaveBeenLastCalledWith({
			reason: "too-long",
			source: "paste",
			number: "(201) 555-0123999",
		});
		expect(input.value).toBe("(201) 555-0123");
	});

	it.each([
		"(201) 555-0123 x123",
		"+1 201-555-0123 ext. 123",
		"+12015550123;ext=123",
	])("pastes %s and reports the extension", (text) => {
		const onReject = vi.fn();
		const onValueChange = vi.fn();
		render(<Uncontrolled onReject={onReject} onValueChange={onValueChange} />);
		const input = getInput();
		act(() => {
			paste(input, text);
		});
		expect(onReject).not.toHaveBeenCalled();
		expect(onValueChange).toHaveBeenCalledWith(
			expect.objectContaining({ e164: "+12015550123", isValid: true }),
			{ reason: "paste", extension: "123" },
		);
		expect(shown(input)).toBe("(201) 555-0123|");
	});
});

describe("forms", () => {
	it("blocks an incomplete number only with validationMessage", () => {
		const incomplete = { countryIso2: "US" as const, nationalNumber: "201" };
		const { rerender } = render(<Uncontrolled value={incomplete} />);
		expect(getInput().checkValidity()).toBe(true);

		rerender(
			<Uncontrolled
				value={incomplete}
				validationMessage={(state) => `Incomplete ${state.country}`}
			/>,
		);
		expect(getInput().validationMessage).toBe("Incomplete US");
		expect(getInput().checkValidity()).toBe(false);

		rerender(
			<Uncontrolled
				value={{ countryIso2: "US", nationalNumber: "2015550123" }}
				validationMessage="Incomplete"
			/>,
		);
		expect(getInput().checkValidity()).toBe(true);
		rerender(
			<Uncontrolled
				value={{ countryIso2: "US", nationalNumber: "" }}
				validationMessage="Incomplete"
			/>,
		);
		expect(getInput().checkValidity()).toBe(true);
	});

	it("validates in the form that receives the value", () => {
		render(
			<>
				<form id="outside" data-testid="outside" />
				<Uncontrolled
					form="outside"
					name="phone"
					defaultValue={{ countryIso2: "US", nationalNumber: "201" }}
					validationMessage="Incomplete"
				/>
			</>,
		);
		const form = screen.getByTestId<HTMLFormElement>("outside");
		expect(form.checkValidity()).toBe(false);
	});

	it("submits plain E.164 that fromFormData also reads", () => {
		render(
			<form data-testid="form">
				<Uncontrolled
					name="phone"
					formValue="e164"
					defaultValue={fromE164("+442079460018")}
				/>
			</form>,
		);
		expect(getInput().value).toBe("020 7946 0018");
		const data = new FormData(screen.getByTestId<HTMLFormElement>("form"));
		expect(data.get("phone")).toBe("+442079460018");
		expect(fromFormData(data, "phone")).toEqual(fromE164("+442079460018"));
	});
});
