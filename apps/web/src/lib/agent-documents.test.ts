// @vitest-environment node
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { agentDocumentPaths, getAgentDocument } from "@/lib/agent-documents";
import { agentResponse, prefersMarkdown } from "@/lib/agent-response";
import { SITE_URL } from "@/lib/seo";

function get(path: string, accept = "*/*") {
	return agentResponse(
		new Request(`${SITE_URL}${path}`, { headers: { accept } }),
	);
}

describe("agent documents", () => {
	it("only links to documents that exist", () => {
		for (const path of agentDocumentPaths) {
			const body = getAgentDocument(path)?.body ?? "";
			for (const [, target] of body.matchAll(
				/https:\/\/phonefield\.vercel\.app(\/[\w./-]*\.(?:md|txt|json))/g,
			)) {
				expect(agentDocumentPaths, `${path} links to ${target}`).toContain(
					target,
				);
			}
			expect(body).not.toContain("](./");
		}
	});

	it("follows the llms.txt structure: H1, summary, then link sections", () => {
		const body = getAgentDocument("/llms.txt")?.body ?? "";
		expect(body).toMatch(/^# PhoneField\n\n> .+\n/);
		expect(body.match(/^# /gm)).toHaveLength(1);
		expect(body).toContain("/recipes/react-hook-form.md");
	});

	it("keeps table cells with unions in one column", () => {
		const row = getAgentDocument("/docs/api.md")
			?.body.split("\n")
			.find((line) => line.startsWith("| `formValue`"));
		expect(row?.split(/(?<!\\)\|/)).toHaveLength(6);
	});

	it("separates npm packages from shadcn/ui components", () => {
		const body = getAgentDocument("/recipes/react-hook-form.md")?.body;
		expect(body).toContain(
			"- npm packages: `react-hook-form`, `@hookform/resolvers`, `zod`\n- shadcn/ui components: `field`, `input-group`\n",
		);
	});

	it("publishes the digest of the skill it serves", async () => {
		const index = await (
			await get("/.well-known/agent-skills/index.json")
		)?.json();
		const [skill] = index.skills;
		const served = await (await get(skill.url))?.text();
		expect(skill.digest).toBe(
			`sha256:${createHash("sha256")
				.update(served ?? "")
				.digest("hex")}`,
		);
	});
});

describe("agent responses", () => {
	it("serves pages as Markdown only to clients that ask for it", async () => {
		const browser =
			"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";
		expect(await get("/", browser)).toBeUndefined();
		expect(await get("/")).toBeUndefined();

		const response = await get("/recipes", "text/markdown, text/html, */*");
		expect(response?.headers.get("content-type")).toContain("text/markdown");
		expect(response?.headers.get("vary")).toBe("Accept");
		expect(response?.headers.get("cache-control")).toContain("no-store");
	});

	it("respects quality values", () => {
		expect(prefersMarkdown("text/html, text/markdown;q=0.5")).toBe(false);
		expect(prefersMarkdown("text/markdown;q=0, */*")).toBe(false);
		expect(prefersMarkdown("text/markdown;q=0.9, text/html;q=0.8")).toBe(true);
	});

	it("leaves unknown files to the router", async () => {
		expect(await get("/recipes/missing.md")).toBeUndefined();
	});
});
