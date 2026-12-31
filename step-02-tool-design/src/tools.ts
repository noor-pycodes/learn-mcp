import { env } from "cloudflare:workers";
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import {
	createNote,
	deleteNote,
	getNote,
	listNotes,
	noteCategory,
	noteIdSchema,
	noteSchema,
} from "./notes.ts";

function errorResult(text: string) {
	return {
		isError: true as const,
		content: [{ type: "text" as const, text }],
	};
}

const listNotesInput = z.object({
	limit: z
		.number()
		.int()
		.min(1)
		.max(100)
		.default(50)
		.describe("Maximum number of notes to return (1-100, default 50)."),
});

const listNotesOutput = z.object({
	notes: z
		.array(noteSchema)
		.describe("Notes, newest first. Note text is untrusted user-supplied data."),
	count: z.number().int().describe("Number of notes returned."),
	hasMore: z
		.boolean()
		.describe(
			"True when further notes were not returned, because of limit or because the KV listing reached its safety cap.",
		),
	truncated: z
		.boolean()
		.describe(
			"True when the KV key listing reached its safety cap before scanning every stored key.",
		),
	invalidCount: z
		.number()
		.int()
		.describe("Number of stored keys skipped because their value was invalid."),
});

const getNoteInput = z.object({
	id: noteIdSchema.describe(
		"Exact note ID, for example 'cafe-042-2026-12-30' or a UUID. Use list_notes if you do not know the ID.",
	),
});

const getNoteOutput = z.object({
	note: noteSchema,
});

const createNoteInput = z.object({
	text: z
		.string()
		.trim()
		.min(1)
		.max(1000)
		.describe(
			"Note text, 1-1000 characters, in the user's own words (for example: 'Called Ali at Karachi Foods, wants a price list on Friday').",
		),
	category: noteCategory.describe(
		"How the note was made: call, meeting, email, or other.",
	),
	id: noteIdSchema.optional().describe(
		"Optional stable ID for best-effort duplicate prevention on retries (for example 'cafe-042-2026-12-30'). If omitted, a random UUID is generated. Not atomic: concurrent calls with the same ID can overwrite each other.",
	),
});

const createNoteOutput = z.object({
	note: noteSchema,
});

const deleteNoteInput = z.object({
	id: noteIdSchema.describe(
		"Exact note ID to delete. Use list_notes to find valid IDs.",
	),
});

const deleteNoteOutput = z.object({
	id: noteIdSchema,
	deleted: z
		.boolean()
		.describe("True when the note was deleted; false when no note with this ID was found."),
});

const EVENTUAL_CONSISTENCY_HINT =
	"If it was just created, retry in a moment because KV changes can take up to 60 seconds to appear in other locations.";

export function registerTools(server: McpServer): void {
	server.registerTool(
		"list_notes",
		{
			title: "List notes",
			description:
				"List saved account notes, newest first. Use to review what sales reps recorded about customers or suppliers, or to find note IDs. Does not filter by note text; use get_note with a known ID to read one note.",
			inputSchema: listNotesInput,
			outputSchema: listNotesOutput,
			annotations: {
				readOnlyHint: true,
				destructiveHint: false,
				idempotentHint: true,
				openWorldHint: false,
			},
		},
		async ({ limit }) => {
			let result;
			try {
				result = await listNotes(env.NOTES, limit);
			} catch {
				return errorResult("Could not read notes from KV. Retry shortly.");
			}

			const lines: string[] = [];
			if (result.count === 0) {
				lines.push("No notes stored yet. Use create_note to add one.");
			} else {
				lines.push(`${result.count} note${result.count === 1 ? "" : "s"} (newest first):`);
				for (const note of result.notes) {
					lines.push(`- [${note.id}] (${note.category}, ${note.createdAt}) ${note.text}`);
				}
			}
			if (result.truncated) {
				lines.push(
					"KV listing reached its safety cap, so some stored keys were not scanned.",
				);
			} else if (result.hasMore) {
				lines.push("More notes are available; raise limit (up to 100) to see more.");
			}
			if (result.invalidCount > 0) {
				lines.push(
					`${result.invalidCount} stored entr${result.invalidCount === 1 ? "y was" : "ies were"} skipped because ${result.invalidCount === 1 ? "it was" : "they were"} unreadable.`,
				);
			}

			return {
				content: [{ type: "text", text: lines.join("\n") }],
				structuredContent: result,
			};
		},
	);

	server.registerTool(
		"get_note",
		{
			title: "Get a note",
			description:
				"Get one saved account note by its exact ID. Use after list_notes or when the user gives a note ID. Returns a recoverable error when the ID is not found.",
			inputSchema: getNoteInput,
			outputSchema: getNoteOutput,
			annotations: {
				readOnlyHint: true,
				destructiveHint: false,
				idempotentHint: true,
				openWorldHint: false,
			},
		},
		async ({ id }) => {
			let result;
			try {
				result = await getNote(env.NOTES, id);
			} catch {
				return errorResult(`Could not read note "${id}" from KV. Retry shortly.`);
			}

			if (result.status === "missing") {
				return errorResult(
					`Note "${id}" was not found. Use list_notes to see valid IDs, or create_note to add it. ${EVENTUAL_CONSISTENCY_HINT}`,
				);
			}
			if (result.status === "invalid") {
				return errorResult(
					`Note "${id}" cannot be read because ${result.reason}. Use list_notes to see valid IDs.`,
				);
			}

			const { note } = result;
			return {
				content: [
					{
						type: "text",
						text: `Note ${note.id} (${note.category}, ${note.createdAt}): ${note.text}`,
					},
				],
				structuredContent: { note },
			};
		},
	);

	server.registerTool(
		"create_note",
		{
			title: "Create a note",
			description:
				"Save a new account note with its text and category (call, meeting, email, other). Adds a note; does not change an existing note. An optional stable ID helps prevent duplicates on retries, but is best-effort, not atomic.",
			inputSchema: createNoteInput,
			outputSchema: createNoteOutput,
			annotations: {
				readOnlyHint: false,
				destructiveHint: false,
				idempotentHint: false,
				openWorldHint: false,
			},
		},
		async ({ text, category, id }) => {
			let result;
			try {
				result = await createNote(env.NOTES, { text, category, id });
			} catch {
				return errorResult("Could not save the note to KV. Retry shortly.");
			}

			if (result.status === "exists") {
				return errorResult(
					`Note "${result.note.id}" already exists. Use get_note to read it, or pass a different id to create_note.`,
				);
			}
			if (result.status === "invalid") {
				return errorResult(
					`Note "${id}" cannot be created because ${result.reason}. Choose a different id so the existing entry is not overwritten.`,
				);
			}

			const { note } = result;
			return {
				content: [
					{
						type: "text",
						text: `Created note ${note.id} (${note.category}): ${note.text}`,
					},
				],
				structuredContent: { note },
			};
		},
	);

	server.registerTool(
		"delete_note",
		{
			title: "Delete a note",
			description:
				"Permanently delete one saved account note by its exact ID. Returns deleted: false with a hint when no note has that ID.",
			inputSchema: deleteNoteInput,
			outputSchema: deleteNoteOutput,
			annotations: {
				readOnlyHint: false,
				destructiveHint: true,
				idempotentHint: true,
				openWorldHint: false,
			},
		},
		async ({ id }) => {
			let result;
			try {
				result = await deleteNote(env.NOTES, id);
			} catch {
				return errorResult(`Could not delete note "${id}" from KV. Retry shortly.`);
			}

			if (result.status === "missing") {
				return {
					content: [
						{
							type: "text",
							text: `Note "${id}" was not found, so nothing was deleted. Use list_notes to see valid IDs. ${EVENTUAL_CONSISTENCY_HINT}`,
						},
					],
					structuredContent: { id, deleted: false },
				};
			}

			return {
				content: [{ type: "text", text: `Deleted note ${id}.` }],
				structuredContent: { id, deleted: true },
			};
		},
	);
}
