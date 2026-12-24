import handler, { createServerEntry } from "@tanstack/react-start/server-entry";
import { agentResponse, withMarkdownLinks } from "@/lib/agent-response";

export default createServerEntry({
	async fetch(request, options) {
		return (
			(await agentResponse(request)) ??
			withMarkdownLinks(request, await handler.fetch(request, options))
		);
	},
});
