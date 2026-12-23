import { defineConfig } from "tsup";

// One output file per source file. Bundling into chunks would drop the
// "use client" directives and put every part in one module, which apps could
// then only include or drop as a whole.
export default defineConfig({
	entry: ["src/**/*.ts", "src/**/*.tsx"],
	format: ["esm"],
	bundle: false,
	splitting: false,
	dts: false,
	sourcemap: true,
	clean: true,
	minify: false,
	tsconfig: "tsconfig.json",
	onSuccess: "tsc -p tsconfig.build.json",
});
