import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

// INTENTIONALLY BAD EXAMPLE — DO NOT REGISTER.
// Teaching example for Step 02 only. Never import this file from
// src/mcp.ts, src/index.ts, or src/tools.ts. The live server must keep
// using the four focused Notes tools in src/tools.ts.

const memoryNotes: string[] = []; // Bad: Worker memory is not shared and can vanish between requests.

export function registerBadTool(server: McpServer): void {
	server.registerTool(
		"handle",
		{
			// Bad: no title and no description. The model has little to go on.
			// Bad: loose schema with no required fields, no enum, no limits, and no .describe().
			inputSchema: z.object({
				action: z.string().optional(),
				data: z.string().optional(),
			}),
			// Bad: no outputSchema and no annotations.
		},
		async ({ action, data }) => {
			// Bad: one tool mixes unrelated read and write operations.
			if (action === "list") {
				return {
					content: [{ type: "text", text: memoryNotes.join(", ") }],
				};
			}

			if (action === "get") {
				const note = memoryNotes.find((entry) => entry.startsWith(String(data)));
				if (!note) {
					// Bad: unhelpful error with no next step.
					return {
						isError: true,
						content: [{ type: "text", text: "Error" }],
					};
				}
				return { content: [{ type: "text", text: note }] };
			}

			if (action === "add") {
				// Bad: no validation, no ID, no structured result.
				memoryNotes.push(String(data));
				return { content: [{ type: "text", text: "ok" }] };
			}

			if (action === "delete") {
				const before = memoryNotes.length;
				const kept = memoryNotes.filter((entry) => !entry.startsWith(String(data)));
				memoryNotes.length = 0;
				memoryNotes.push(...kept);
				// Bad: vague text, no structured content, no useful "not found" hint.
				return {
					content: [
						{
							type: "text",
							text: before === kept.length ? "not found" : "done",
						},
					],
				};
			}

			// Bad: opaque failure instead of a recoverable message.
			throw new Error("bad input");
		},
	);
}
