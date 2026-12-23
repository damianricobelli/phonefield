import type { PhoneField } from "phonefield";
import {
	buildValue,
	countries,
	fromE164,
	fromFormData,
	getCountries,
	getExampleNumber,
	isValid,
	parse,
	toFormValue,
} from "phonefield/utils";

export function inspectPhone(value: PhoneField.Value, formData: FormData) {
	return {
		built: buildValue("US", "4155552671"),
		defaultCountry: countries.get("US"),
		example: getExampleNumber("GB", "international"), // "+44 7400 123456"
		extracted: parse("Call +1 415 555 2671", { extract: true }),
		french: getCountries("fr").get("US"), // name: "États-Unis"
		fromDatabase: fromE164("+14155552671"),
		fromForm: fromFormData(formData, "phone"),
		isValid: isValid(value),
		national: parse("(415) 555-2671", { defaultCountry: "US" }),
		parsed: parse(value),
		serialized: toFormValue(value),
	};
}
