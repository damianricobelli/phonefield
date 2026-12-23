import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, posix, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import metadata from "libphonenumber-js/min/metadata";
import { bundle, dist, partsModule } from "./bundle.mjs";

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const adapters = ["base-ui", "radix", "react-aria"];
const entries = ["index", ...adapters.map((adapter) => `${adapter}/index`)];
const CLIENT_DIRECTIVE = /^"use client";/;
const readDist = (file) => readFileSync(resolve(dist, file), "utf8");
const utilitiesDeclarations = readFileSync(
	resolve(dist, "public-utils.d.ts"),
	"utf8",
);
const utilitiesModule = await import(
	pathToFileURL(resolve(dist, "public-utils.js")).href
);
const publicDeclarations = [
	"index.d.ts",
	"base-ui/types.d.ts",
	"radix/types.d.ts",
	"react-aria/types.d.ts",
	"types.d.ts",
]
	.map((file) => readFileSync(resolve(dist, file), "utf8"))
	.join("\n");

// The client boundary sits on the modules that need it. The entries stay
// outside it, because Server Components cannot read `PhoneField.Root` from an
// object that a client module exports.
for (const file of [
	"core/context.js",
	...adapters.flatMap((adapter) =>
		["root", "input", "field", "country"].map(
			(name) => `${adapter}/${name}.js`,
		),
	),
]) {
	assert.match(
		readDist(file),
		CLIENT_DIRECTIVE,
		`dist/${file} must be a React client module`,
	);
}
for (const entry of [
	...entries,
	...adapters.map((adapter) => `${adapter}/parts`),
	"public-utils",
	"utils",
]) {
	assert.doesNotMatch(
		readDist(`${entry}.js`),
		CLIENT_DIRECTIVE,
		`dist/${entry}.js must stay readable from Server Components`,
	);
}

for (const entry of entries) {
	const module = await import(pathToFileURL(resolve(dist, `${entry}.js`)).href);
	assert.deepEqual(
		Object.keys(module).sort(),
		["PhoneField", "usePhoneField", "usePhoneFieldCountry"],
		`dist/${entry}.js must publish exactly PhoneField and its hooks`,
	);
	for (const [name, part] of Object.entries(module.PhoneField)) {
		assert.ok(
			typeof part === "function" || part?.$$typeof,
			`PhoneField.${name} must be a component`,
		);
	}
	assert.ok(
		!externalImports(`${entry}.js`).has("libphonenumber-js/mobile/examples"),
		`dist/${entry}.js must not load example-number metadata`,
	);
}

/** Bare module specifiers reachable from a dist entry. */
function externalImports(file, seen = new Set()) {
	if (seen.has(file)) return new Set();
	seen.add(file);
	const specifiers = new Set();
	for (const [, specifier] of readDist(file).matchAll(
		/(?:from|import)\s*["']([^"']+)["']/g,
	)) {
		if (specifier.startsWith(".")) {
			const target = posix.join(posix.dirname(file), specifier);
			for (const nested of externalImports(target, seen)) {
				specifiers.add(nested);
			}
		} else {
			specifiers.add(specifier);
		}
	}
	return specifiers;
}
const adapterImports = {
	"base-ui": /@base-ui\/react/,
	radix: /radix-ui/,
	"react-aria": /react-aria-components/,
};
for (const [entry, pattern] of Object.entries(adapterImports)) {
	const imports = [...externalImports(`${entry}/index.js`)];
	for (const [other, otherPattern] of Object.entries(adapterImports)) {
		if (other === entry) continue;
		assert.ok(
			!imports.some((specifier) => otherPattern.test(specifier)),
			`phonefield/${entry} must not import ${other}: ${imports.join(", ")}`,
		);
	}
	assert.ok(
		imports.some((specifier) => pattern.test(specifier)),
		`phonefield/${entry} must import its own primitives`,
	);
}
// libphonenumber-js ships two builds: `core` and `min` load `es6/`, while
// `core/es6` loads `es6-modern/`. Mixing them bundles both copies (+5.6 KB
// gzip). `min/es6` bundles its own metadata, which an app could not replace.
const libphonenumberSubpaths =
	/^libphonenumber-js\/(?:core\/es6|min\/metadata|mobile\/examples)$/;
for (const entry of [...entries, "public-utils"]) {
	for (const specifier of externalImports(`${entry}.js`)) {
		if (!specifier.startsWith("libphonenumber-js")) continue;
		assert.match(
			specifier,
			libphonenumberSubpaths,
			`dist/${entry}.js imports ${specifier}`,
		);
	}
}

// An app that brings its own picker must not pay for the built-in one.
for (const adapter of adapters) {
	const { modules } = await bundle(partsModule(adapter, ["Root", "Input"]));
	const extra = modules.filter((id) =>
		/dist\/[\w-]+\/country\.js$|\/(?:[Cc]ombobox|[Pp]opover|ListBox|Select)\b/.test(
			id,
		),
	);
	assert.deepEqual(
		extra,
		[],
		`phonefield/${adapter} must tree-shake the country picker`,
	);
}

// Aliasing the metadata module replaces it everywhere.
{
	const keep = ["US", "AR"];
	const pick = (record, keys) =>
		Object.fromEntries(keys.map((key) => [key, record[key]]));
	const reduced = {
		...metadata,
		country_calling_codes: { 1: ["US"], 54: ["AR"] },
		countries: pick(metadata.countries, keep),
	};
	const { code } = await bundle(
		`export * from ${JSON.stringify(resolve(dist, "public-utils.js"))};`,
		{
			alias: {
				"libphonenumber-js/min/metadata": `data:text/javascript,export default ${encodeURIComponent(JSON.stringify(reduced))}`,
			},
		},
	);
	const utilities = await import(
		`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`
	);
	assert.deepEqual([...utilities.getCountries().keys()].sort(), ["AR", "US"]);
	assert.equal(utilities.isValid("+12015550123"), true);
	assert.ok(code.length < 80_000, "custom metadata must replace the default");
}

assert.deepEqual(
	Object.keys(utilitiesModule).sort(),
	[
		"buildValue",
		"countries",
		"fromE164",
		"fromFormData",
		"getCountries",
		"getExampleNumber",
		"isValid",
		"parse",
		"toFormValue",
	],
	"phonefield/utils must publish exactly the documented named helpers",
);
assert.doesNotMatch(
	publicDeclarations,
	/\b(?:PhoneFieldCountryCodeValue|PhoneFieldCountryName|CountryCodeValue|CountryName)\b/,
	"published declarations must not expose removed deprecated country aliases",
);
assert.doesNotMatch(
	utilitiesDeclarations,
	/\b(?:getCountriesMap|isValidPhoneField|normalizeLang|onlyDigits|parsePhoneField|resolveCountry|PhoneFieldUtils)\b|from\s+["']\.\/utils\.js["']/,
	"phonefield/utils must not expose internal helpers or the removed facade",
);
assert.match(
	utilitiesDeclarations,
	/\b(?:buildValue|countries|fromE164|fromFormData|getCountries|getExampleNumber|isValid|parse|toFormValue)\b/,
	"phonefield/utils must expose only the documented named helpers",
);

for (const file of [
	"index.js.map",
	"index.d.ts",
	"base-ui/index.d.ts",
	"radix/index.d.ts",
	"react-aria/index.d.ts",
	"public-utils.js.map",
	"public-utils.d.ts",
	"types.d.ts",
]) {
	assert.ok(existsSync(resolve(dist, file)), `dist/${file} is missing`);
}

// React Aria's own declarations use ES2022 library types (Intl.Segmenter).
for (const config of [
	"tsconfig.verify.json",
	"tsconfig.verify.react-aria.json",
]) {
	const typecheck = spawnSync("tsc", ["-p", resolve(scriptDirectory, config)], {
		stdio: "inherit",
		shell: process.platform === "win32",
	});
	assert.equal(
		typecheck.status,
		0,
		`published declarations must support NodeNext (${config})`,
	);
}
