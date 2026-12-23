export {
	type UsePhoneFieldCountryReturnValue,
	type UsePhoneFieldReturnValue,
	usePhoneField,
	usePhoneFieldCountry,
} from "../core/context.js";
// A namespace export keeps every part a separate binding: bundlers drop the
// ones an app does not use, and Server Components can render the rest.
export * as PhoneField from "./parts.js";
