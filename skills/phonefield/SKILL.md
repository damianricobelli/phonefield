---
name: phonefield
description: Add, customize, validate, or migrate international phone number inputs in React with the phonefield package (Base UI, Radix UI, or React Aria). Use when a task involves a phone input, a country code picker, E.164 output, phone validation, or upgrading phonefield from v1 to v2.
---

# PhoneField

Composable, accessible React phone input built on `libphonenumber-js`. Parts are unstyled and take `className`.

## Pick the entry

Use the primitives library the project already has. Check `package.json` before installing anything.

| Library | Install | Import |
| --- | --- | --- |
| Base UI | `phonefield @base-ui/react` | `phonefield` |
| React Aria | `phonefield react-aria-components` | `phonefield/react-aria` |
| Radix UI | `phonefield radix-ui` | `phonefield/radix` |

Server and shared helpers come from `phonefield/utils`, whichever entry you use.

## Start here

```tsx
import { PhoneField } from "phonefield";

export function PhoneNumber() {
  return (
    <PhoneField.Root name="phone" defaultCountry="US" required>
      <PhoneField.Label>Phone</PhoneField.Label>
      <PhoneField.Group className="flex rounded-lg border data-invalid:border-red-500">
        <PhoneField.Country />
        <PhoneField.Input />
      </PhoneField.Group>
      <PhoneField.Error />
    </PhoneField.Root>
  );
}
```

`<PhoneField.Country />` without children is a complete, searchable picker. Compose its parts only to customize them.

## Rules

- `onValueChange(value, { reason })` emits `{ countryIso2, countryDialCode, nationalNumber, e164, isValid }`. Store `e164`.
- Load a stored number with `defaultValue={fromE164(user.phone)}`. Do not split the string by hand.
- With `name`, Root submits one FormData entry. Rebuild it on the server with `fromFormData(formData, "phone")` and check `isValid`; never trust the client's result.
- Style the shell on `Group` with `data-focused`, `data-invalid`, and `data-disabled`. Do not track focus or touched state yourself.
- The country popup is portaled, so style its parts directly, not through Root selectors.
- Use `Label`, `Description`, and `Error` instead of wiring `htmlFor` and `aria-describedby`. Without `Label`, give `Input` an `aria-label`.
- When a form library owns validation, pass `invalid` and `autoInvalid={false}`.
- Compose with `render` in Base UI and React Aria, and with `asChild` in Radix. The Country parts differ between entries, so read the guide before composing them.
- In React Server Components, handlers, function children, and `usePhoneField()` need a `"use client"` file.

## Read more

Fetch only what the task needs:

- [Guide](https://phonefield.vercel.app/docs/guide.md): composition per library, field state, forms, bundle size
- [API reference](https://phonefield.vercel.app/docs/api.md): props, parts, hooks, and utilities
- [Migration](https://phonefield.vercel.app/docs/migration.md): v1 to v2
- [Recipes](https://phonefield.vercel.app/recipes.md): complete components for React Hook Form, TanStack Form, OTP, drawers, and more
