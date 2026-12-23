import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite";

const packageDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const dist = resolve(packageDirectory, "dist");

const ENTRY = "virtual:entry";
const REACT = /^react(?:-dom)?(?:\/.*)?$/;

/**
 * Bundles a module the way an app does (minified, tree-shaken, React external)
 * and returns its code, gzip size in KB, and the modules that contributed code.
 */
export async function bundle(source, { alias = {} } = {}) {
	const { output } = await build({
		root: packageDirectory,
		configFile: false,
		logLevel: "error",
		define: { "process.env.NODE_ENV": '"production"' },
		resolve: { alias },
		plugins: [
			{
				name: "entry",
				resolveId: (id) => (id === ENTRY ? `\0${ENTRY}` : undefined),
				load: (id) => (id === `\0${ENTRY}` ? source : undefined),
			},
		],
		build: {
			write: false,
			minify: true,
			rolldownOptions: {
				input: ENTRY,
				external: REACT,
				preserveEntrySignatures: "strict",
			},
		},
	});
	const chunks = output.filter((item) => item.type === "chunk");
	const code = chunks.map((chunk) => chunk.code).join("\n");
	return {
		code,
		size: gzipSync(code).length / 1000,
		modules: chunks.flatMap((chunk) =>
			Object.entries(chunk.modules)
				.filter(([, module]) => module.renderedLength > 0)
				.map(([id]) => id),
		),
	};
}

/** Source of an app module that uses the given parts of an adapter. */
export function partsModule(entry, parts) {
	const path = JSON.stringify(resolve(dist, entry, "index.js"));
	const used = parts.map((part) => `PhoneField.${part}`).join(", ");
	return `import { PhoneField } from ${path}; export default [${used}];`;
}
