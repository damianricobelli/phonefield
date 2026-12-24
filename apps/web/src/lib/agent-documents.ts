import { createHash } from "node:crypto";
import { version } from "phonefield/package.json";
import { recipeCategories, recipes } from "@/components/recipe-catalog";
import {
	type ApiProperty,
	countryHookKeys,
	countryParts,
	countryProperties,
	fieldParts,
	hookProperties,
	inputProperties,
	rootProperties,
	rootStateAttributes,
	utilityProperties,
} from "@/lib/api-reference";
import { type Primitive, primitives } from "@/lib/primitives";
import { absoluteUrl, REPOSITORY_URL, SITE_NAME } from "@/lib/seo";
import migrationSource from "../../../../packages/phonefield/MIGRATION.md?raw";
import guideSource from "../../../../packages/phonefield/README.md?raw";
import skillSource from "../../../../skills/phonefield/SKILL.md?raw";

/**
 * Text versions of the site for LLMs and agents, built from the sources the
 * pages and the package already use, so there is no second copy to maintain.
 */
export type AgentDocument = {
	body: string;
	contentType: string;
	/** HTML page with the same content, when there is one. */
	canonicalPath?: string;
};

const MARKDOWN = "text/markdown; charset=utf-8";
const TEXT = "text/plain; charset=utf-8";
const JSON_TYPE = "application/json; charset=utf-8";

const SUMMARY =
	"Composable, accessible React phone input for Base UI, Radix UI, or React Aria, built on libphonenumber-js. Unstyled, formats as you type, and outputs E.164.";

const SKILL_PATH = "/.well-known/agent-skills/phonefield/SKILL.md";

const blockSources = import.meta.glob<string>(
	["../blocks/*/*.tsx", "!../blocks/**/*.test.tsx"],
	{ query: "?raw", import: "default", eager: true },
);

type Recipe = (typeof recipes)[number];

function recipeSource(recipe: Recipe, primitive: Primitive) {
	const path = `../blocks/${primitive}/${recipe.block}.tsx`;
	const source = blockSources[path];
	if (!source) throw new Error(`Missing source: ${path}`);
	return source.trim();
}

function joinSections(...sections: string[]) {
	return `${sections.map((section) => section.trim()).join("\n\n")}\n`;
}

function table(
	headings: readonly string[],
	rows: readonly (readonly string[])[],
) {
	const line = (cells: readonly string[]) =>
		`| ${cells.map((cell) => cell.replaceAll("|", "\\|")).join(" | ")} |`;
	return [line(headings), line(headings.map(() => "---")), ...rows.map(line)]
		.join("\n")
		.trim();
}

function propertyTable(rows: readonly ApiProperty[], label = "Prop") {
	return table(
		[label, "Type", "Default", "Description"],
		rows.map((row) => [
			`\`${row.name}\``,
			`\`${row.type}\``,
			row.defaultValue,
			row.description,
		]),
	);
}

/** Moves every heading one level down, leaving fenced code alone. */
function nestHeadings(markdown: string) {
	let fenced = false;
	return markdown
		.split("\n")
		.map((line) => {
			if (line.startsWith("```")) fenced = !fenced;
			return !fenced && /^#{1,5} /.test(line) ? `#${line}` : line;
		})
		.join("\n");
}

const guide = guideSource
	.replace(/^# .*$/m, `# ${SITE_NAME} guide`)
	.replaceAll("./MIGRATION.md", absoluteUrl("/docs/migration.md"));

const api = joinSections(
	`# ${SITE_NAME} API reference`,
	`Version ${version}. \`phonefield\`, \`phonefield/radix\`, and \`phonefield/react-aria\` share Root, Input, the field parts, and the hooks. The Country parts below are the Base UI ones; the [guide](${absoluteUrl("/docs/guide.md")}) maps them to the other libraries.`,
	"## PhoneField.Root",
	propertyTable(rootProperties),
	"## State attributes",
	"Root and the field parts carry these attributes. Boolean ones are present only when true. `className` and `style` functions receive the same state, and `usePhoneField().state` returns it.",
	table(
		["Attribute", "State key", "Present when"],
		rootStateAttributes.map((row) => [
			`\`${row.attribute}\``,
			`\`${row.key}\``,
			row.description,
		]),
	),
	"## Field parts",
	table(
		["Part", "Element", "data-slot", "Behavior"],
		fieldParts.map((part) => [
			`\`${part.name}\``,
			`\`${part.element}\``,
			`\`${part.slot}\``,
			part.behavior,
		]),
	),
	"## PhoneField.Input",
	propertyTable(inputProperties),
	"## PhoneField.Country",
	propertyTable(countryProperties),
	"## Country parts",
	table(
		["Part", "Wraps", "data-slot", "Defaults"],
		countryParts.map((part) => [
			`\`${part.name}\``,
			`\`${part.wraps}\``,
			`\`${part.slot}\``,
			part.defaults,
		]),
	),
	"## usePhoneField()",
	`Must be called inside \`PhoneField.Root\`. \`usePhoneFieldCountry()\` returns only ${countryHookKeys.map((key) => `\`${key}\``).join(", ")}, and does not re-render its component while the user types.`,
	propertyTable(hookProperties, "Field"),
	"## phonefield/utils",
	"Named exports that run on the client and the server.",
	propertyTable(utilityProperties, "Export"),
);

const migration = migrationSource.replace(
	/^# .*$/m,
	`# ${SITE_NAME} migration guide`,
);

const uiComponents = Object.keys(
	import.meta.glob("../components/ui/*.tsx"),
).map((path) => path.replace(/^.*\/|\.tsx$/g, ""));

/** `requires` mixes npm packages and shadcn/ui components; agents install each differently. */
function requirements({ requires }: Recipe) {
	const list = (names: readonly string[]) =>
		names.map((name) => `\`${name}\``).join(", ");
	const components = requires.filter((name) => uiComponents.includes(name));
	const packages = requires.filter((name) => !uiComponents.includes(name));
	return [
		...(packages.length > 0 ? [`- npm packages: ${list(packages)}`] : []),
		`- shadcn/ui components: ${list(components)}`,
	];
}

function recipePath(recipe: Recipe) {
	return `/recipes/${recipe.id}.md`;
}

function recipeDocument(
	recipe: Recipe,
	variants: readonly (typeof primitives)[number][] = primitives,
) {
	return joinSections(
		`# ${recipe.title}`,
		recipe.description,
		[
			`- Use when: ${recipe.useWhen}`,
			...requirements(recipe),
			`- Accessibility: ${recipe.accessibility}`,
		].join("\n"),
		...variants.flatMap(({ value, label, packageName }) => [
			`## ${label}`,
			`Install \`phonefield\` and \`${packageName}\`.`,
			`\`\`\`tsx\n${recipeSource(recipe, value)}\n\`\`\``,
		]),
	);
}

function recipeLinks(category: (typeof recipeCategories)[number]) {
	return recipes
		.filter((recipe) => recipe.category === category)
		.map(
			(recipe) =>
				`- [${recipe.title}](${absoluteUrl(recipePath(recipe))}): ${recipe.description}`,
		)
		.join("\n");
}

const recipesIndex = joinSections(
	`# ${SITE_NAME} recipes`,
	"Complete components to copy. Each file has the source for Base UI, React Aria, and Radix UI.",
	...recipeCategories.flatMap((category) => [
		`## ${category}`,
		recipeLinks(category),
	]),
);

const llms = joinSections(
	`# ${SITE_NAME}`,
	`> ${SUMMARY}`,
	`Current version: ${version}. Import from \`phonefield\` with Base UI, \`phonefield/react-aria\` with React Aria, or \`phonefield/radix\` with Radix UI, and use the library the project already has. Version 2 replaced the v1 configuration props on \`PhoneField.Country\` (\`classNames\`, \`slotProps\`, \`renderCountryItem\`) with composable parts.`,
	"## Docs",
	[
		`- [Guide](${absoluteUrl("/docs/guide.md")}): installation, composition, field state, forms, and bundle size`,
		`- [API reference](${absoluteUrl("/docs/api.md")}): props, parts, state attributes, hooks, and utilities`,
		`- [Migration](${absoluteUrl("/docs/migration.md")}): changes between versions, including v1 to v2`,
		`- [Agent skill](${absoluteUrl(SKILL_PATH)}): short instructions for coding agents`,
	].join("\n"),
	"## Recipes",
	recipeCategories.map(recipeLinks).join("\n"),
	"## Optional",
	[
		`- [Everything in one file](${absoluteUrl("/llms-full.txt")}): guide, API reference, migration, and Base UI recipes`,
		`- [Source code](${REPOSITORY_URL}): GitHub repository`,
	].join("\n"),
);

const home = joinSections(
	`# ${SITE_NAME}`,
	`> ${SUMMARY}`,
	`Recipes: ${absoluteUrl("/recipes.md")}`,
	nestHeadings(guide),
	nestHeadings(api),
	nestHeadings(migration),
);

const llmsFull = joinSections(
	home,
	`## ${SITE_NAME} recipes (Base UI)`,
	`React Aria and Radix UI versions are in the file of each recipe, listed in ${absoluteUrl("/recipes.md")}.`,
	...recipes.map((recipe) =>
		nestHeadings(nestHeadings(recipeDocument(recipe, [primitives[0]]))),
	),
);

const skillDescription = /^description: (.+)$/m.exec(skillSource)?.[1];
if (!skillDescription) throw new Error("SKILL.md needs a description");

/** https://github.com/cloudflare/agent-skills-discovery-rfc */
const skillsIndex = {
	$schema: "https://schemas.agentskills.io/discovery/0.2.0/schema.json",
	skills: [
		{
			name: "phonefield",
			type: "skill-md",
			description: skillDescription,
			url: SKILL_PATH,
			digest: `sha256:${createHash("sha256").update(skillSource).digest("hex")}`,
		},
	],
};

/** https://agenticresourcediscovery.org/spec/ */
const aiCatalog = {
	specVersion: "1.0",
	host: {
		displayName: SITE_NAME,
		documentationUrl: absoluteUrl("/llms.txt"),
	},
	entries: [
		{
			identifier: `urn:air:${new URL(absoluteUrl()).hostname}:phonefield:skill`,
			type: "application/agent-skills+md",
			url: absoluteUrl(SKILL_PATH),
			displayName: SITE_NAME,
			description: skillDescription,
			version,
			representativeQueries: [
				"Add an international phone number input to a React form",
				"Validate a phone number and store it as E.164 in React",
				"Build a searchable country code picker with Radix UI or Base UI",
				"Migrate phonefield from v1 to v2",
			],
		},
	],
};

const documents = new Map<string, AgentDocument>([
	["/llms.txt", { body: llms, contentType: TEXT }],
	["/llms-full.txt", { body: llmsFull, contentType: TEXT }],
	["/index.md", { body: home, contentType: MARKDOWN, canonicalPath: "/" }],
	["/docs/guide.md", { body: guide, contentType: MARKDOWN }],
	["/docs/api.md", { body: api, contentType: MARKDOWN }],
	["/docs/migration.md", { body: migration, contentType: MARKDOWN }],
	[
		"/recipes.md",
		{ body: recipesIndex, contentType: MARKDOWN, canonicalPath: "/recipes" },
	],
	...recipes.map((recipe): [string, AgentDocument] => [
		recipePath(recipe),
		{ body: recipeDocument(recipe), contentType: MARKDOWN },
	]),
	[SKILL_PATH, { body: skillSource, contentType: MARKDOWN }],
	[
		"/.well-known/agent-skills/index.json",
		{ body: JSON.stringify(skillsIndex, null, 2), contentType: JSON_TYPE },
	],
	[
		"/.well-known/ai-catalog.json",
		{ body: JSON.stringify(aiCatalog, null, 2), contentType: JSON_TYPE },
	],
]);

export function getAgentDocument(path: string) {
	return documents.get(path);
}

export const agentDocumentPaths = [...documents.keys()];
