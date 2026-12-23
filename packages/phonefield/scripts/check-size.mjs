import { bundle, partsModule } from "./bundle.mjs";

/**
 * Gzip budgets in KB, with React external. They include the primitives library
 * and libphonenumber-js, so a dependency update can move them: raise a budget
 * on purpose, not to make CI pass.
 */
const BUDGETS = [
	{ entry: "base-ui", parts: ["Root", "Input"], limit: 45 },
	{ entry: "base-ui", parts: ["Root", "Input", "Country"], limit: 90 },
	{ entry: "radix", parts: ["Root", "Input"], limit: 43 },
	{ entry: "radix", parts: ["Root", "Input", "Country"], limit: 68 },
	{ entry: "react-aria", parts: ["Root", "Input"], limit: 47 },
	{ entry: "react-aria", parts: ["Root", "Input", "Country"], limit: 105 },
];

for (const { entry, parts, limit } of BUDGETS) {
	const { size } = await bundle(partsModule(entry, parts));
	const isOver = size > limit;
	if (isOver) process.exitCode = 1;
	console.log(
		`${isOver ? "OVER" : "ok  "} ${entry} ${parts.join(" + ")}: ` +
			`${size.toFixed(1)} KB (budget ${limit} KB)`,
	);
}
