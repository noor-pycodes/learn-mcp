import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

const greetInput = z.object({
	name: z
		.string()
		.trim()
		.min(1)
		.max(100)
		.describe("Name of the person to greet"),
});

const greetOutput = z.object({
	greeting: z.string(),
});

const getTimeInput = z.object({
	timezone: z
		.string()
		.trim()
		.max(100)
		.optional()
		.describe("IANA time zone, for example Asia/Karachi; defaults to UTC"),
});

const getTimeOutput = z.object({
	timezone: z.string(),
	time: z.string(),
});

export function registerTools(server: McpServer): void {
	server.registerTool(
		"greet",
		{
			title: "Greet someone",
			description:
				"Return a friendly greeting for a given name. Use when the user asks to be greeted or to say hello to someone by name.",
			inputSchema: greetInput,
			outputSchema: greetOutput,
			annotations: {
				readOnlyHint: true,
				destructiveHint: false,
				idempotentHint: true,
				openWorldHint: false,
			},
		},
		async ({ name }) => {
			const greeting = `Hello, ${name}!`;
			return {
				content: [{ type: "text", text: greeting }],
				structuredContent: { greeting },
			};
		},
	);

	server.registerTool(
		"get_time",
		{
			title: "Get the current time",
			description:
				"Return the current date and time in an IANA time zone (UTC if none is given). Use for questions like 'what time is it in Lahore?'.",
			inputSchema: getTimeInput,
			outputSchema: getTimeOutput,
			annotations: {
				readOnlyHint: true,
				destructiveHint: false,
				idempotentHint: false,
				openWorldHint: false,
			},
		},
		async ({ timezone }) => {
			const zone = timezone ?? "UTC";
			let time: string;
			try {
				// Validate the IANA zone separately: workerd's Intl rejects some
				// option combinations (e.g. timeZoneName with dateStyle) with a
				// different error, which must not be reported as a bad time zone.
				new Intl.DateTimeFormat("en-GB", { timeZone: zone });
				time = new Intl.DateTimeFormat("en-GB", {
					timeZone: zone,
					dateStyle: "medium",
					timeStyle: "long",
				}).format(new Date());
			} catch {
				return {
					isError: true,
					content: [
						{
							type: "text",
							text: `Unknown IANA time zone "${zone}". Try a name such as Asia/Karachi, America/New_York or UTC.`,
						},
					],
				};
			}
			return {
				content: [{ type: "text", text: `Current time in ${zone}: ${time}` }],
				structuredContent: { timezone: zone, time },
			};
		},
	);
}
