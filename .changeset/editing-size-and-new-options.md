---
"phonefield": minor
---

Mid-number editing, smaller bundles, Server Components, and new options for forms and custom pickers. Nothing was removed or renamed.

**Fixed**

- Typing or deleting in the middle of the number keeps the caret in place. It used to jump to the end.
- `setCountry` followed by `setNumber` in the same handler works in a controlled field. The country used to be lost.
- Digits typed in other scripts, such as Arabic, are converted instead of dropped.

**Size and rendering**

- Bundlers that follow re-exported namespaces, such as Vite (Rolldown), leave out the parts you do not use. `Root` and `Input` without the built-in picker are about half the size.
- `libphonenumber-js/min/metadata` is the only source of phone metadata, so an app can alias it to metadata for a few countries. See "Bundle size" in the README.
- The React Aria list loads when the picker is first focused or opened, instead of on mount.
- `usePhoneFieldCountry()` returns the country half of `usePhoneField()`; components that use it do not re-render while the user types.
- `PhoneField` parts can be rendered from React Server Components.

**New**

- `fromE164(e164, { country })` builds a value from a stored number, and `buildValue` accepts an ISO2 code and `{ format }`.
- `setValue({ countryIso2, nationalNumber })` in `usePhoneField()` replaces both in one change. `setNumber` and `setValue` return whether the value was applied.
- Root: `formValue="e164"` submits plain text, `validationMessage` turns on native validation, and `onReject` reports numbers that are too long.
- `onValueChange` details include the `extension` of a pasted number.
- The country search ranks its results and knows common names such as "UK" and "Holland". Radix and React Aria `Country` accept `filter`.
