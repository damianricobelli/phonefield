"use client";

import { Input as AriaInput } from "react-aria-components/Input";
import { withRef } from "../core/compat.js";
import { usePhoneFieldInput } from "../core/input.js";
import type * as PhoneField from "./types.js";

/** React Aria Input bound to the selected country. */
export const Input = withRef(function Input(props: PhoneField.InputProps) {
	return <AriaInput {...usePhoneFieldInput(props)} />;
});
