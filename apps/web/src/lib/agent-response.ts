import { absoluteUrl, MARKDOWN_PAGES } from "@/lib/seo";

/** Quality of a media type in an Accept header, or 0 when it is not listed. */
function quality(accept: string, mediaType: string) {
	for (const range of accept.toLowerCase().split(",")) {
		const [type, ...parameters] = range.split(";").map((part) => part.trim());
		if (type !== mediaType) continue;
		const q = parameters.find((parameter) => parameter.startsWith("q="));
		return q ? Number(q.slice(2)) || 0 : 1;
	}
	return 0;
}

/** Only clients that name text/markdown get it; browsers never do. */
export function prefersMarkdown(accept: string | null) {
	if (!accept) return false;
	const markdown = quality(accept, "text/markdown");
	return markdown > 0 && markdown >= quality(accept, "text/html");
}

/**
 * Answers requests for the text versions of the site: llms.txt, the .md files,
 * the well-known manifests, and pages requested as text/markdown.
 */
export async function agentResponse(request: Request) {
	if (request.method !== "GET" && request.method !== "HEAD") return undefined;

	const { pathname } = new URL(request.url);
	const markdownPath = MARKDOWN_PAGES[pathname];
	const negotiated =
		markdownPath !== undefined &&
		prefersMarkdown(request.headers.get("accept"));
	if (!negotiated && !/\.(md|txt|json)$/.test(pathname)) return undefined;

	// Loaded on demand: page requests never need the documents.
	const { getAgentDocument } = await import("@/lib/agent-documents");
	const document = getAgentDocument(negotiated ? markdownPath : pathname);
	if (!document) return undefined;

	const links = [`<${absoluteUrl("/llms.txt")}>; rel="describedby"`];
	if (document.canonicalPath) {
		links.push(`<${absoluteUrl(document.canonicalPath)}>; rel="canonical"`);
	}
	const headers = new Headers({
		"content-type": document.contentType,
		"access-control-allow-origin": "*",
		"x-content-type-options": "nosniff",
		link: links.join(", "),
		// The CDN copy lasts until the next deploy. A negotiated page shares its
		// URL with the HTML, so it must never be stored there.
		"cache-control": negotiated
			? "private, no-store"
			: "public, max-age=0, s-maxage=86400, must-revalidate",
	});
	if (negotiated) headers.set("vary", "Accept");

	return new Response(request.method === "HEAD" ? null : document.body, {
		headers,
	});
}

/** Tells agents that a page has a Markdown version. */
export function withMarkdownLinks(request: Request, response: Response) {
	const markdownPath = MARKDOWN_PAGES[new URL(request.url).pathname];
	if (!markdownPath || !response.ok) return response;

	const headers = new Headers(response.headers);
	headers.append("vary", "Accept");
	headers.append(
		"link",
		`<${markdownPath}>; rel="alternate"; type="text/markdown", </llms.txt>; rel="describedby"`,
	);
	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers,
	});
}
