import { env, exports } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

type McpResult = {
	content?: Array<{ type: string; text?: string }>;
	structuredContent?: unknown;
	isError?: boolean;
};

type McpBody = {
	jsonrpc?: string;
	id?: number;
	result?: McpResult;
	error?: { code?: number; message?: string };
};

async function clearNotes(): Promise<void> {
	let cursor: string | null = null;
	do {
		const page: KVNamespaceListResult<unknown> = await env.NOTES.list({
			prefix: "note:",
			cursor,
			limit: 100,
		});
		await Promise.all(page.keys.map((key: { name: string }) => env.NOTES.delete(key.name)));
		if (page.list_complete) return;
		cursor = page.cursor;
	} while (cursor);
}

function callTool(name: string, args: unknown, id = 1): Promise<Response> {
	return exports.default.fetch(
		new Request("https://example.com/mcp", {
			method: "POST",
			headers: {
				"content-type": "application/json",
				accept: "application/json, text/event-stream",
			},
			body: JSON.stringify({
				jsonrpc: "2.0",
				id,
				method: "tools/call",
				params: { name, arguments: args },
			}),
		}),
	);
}

function listTools(id = 1): Promise<Response> {
	return exports.default.fetch(
		new Request("https://example.com/mcp", {
			method: "POST",
			headers: {
				"content-type": "application/json",
				accept: "application/json, text/event-stream",
			},
			body: JSON.stringify({
				jsonrpc: "2.0",
				id,
				method: "tools/list",
				params: {},
			}),
		}),
	);
}

async function readBody(response: Response): Promise<McpBody> {
	const text = await response.text();
	const dataLine = text.split("\n").find((line) => line.startsWith("data: "));
	return JSON.parse(dataLine ? dataLine.slice(6) : text) as McpBody;
}

function resultText(body: McpBody): string {
	return body.result?.content?.[0]?.text ?? "";
}

describe("notes MCP tools", () => {
	beforeEach(async () => {
		await clearNotes();
	});

	it("lists the four notes tools with titles and annotations", async () => {
		const response = await listTools();
		expect(response.status).toBe(200);
		const body = await readBody(response);
		const tools = (body.result as { tools?: Array<Record<string, unknown>> } | undefined)?.tools ?? [];
		const byName = new Map(tools.map((tool) => [String(tool.name), tool]));

		expect([...byName.keys()].sort()).toEqual([
			"create_note",
			"delete_note",
			"get_note",
			"list_notes",
		]);

		expect(byName.get("list_notes")?.title).toBe("List notes");
		expect(byName.get("get_note")?.title).toBe("Get a note");
		expect(byName.get("create_note")?.title).toBe("Create a note");
		expect(byName.get("delete_note")?.title).toBe("Delete a note");

		expect(byName.get("list_notes")?.annotations).toMatchObject({
			readOnlyHint: true,
			destructiveHint: false,
		});
		expect(byName.get("get_note")?.annotations).toMatchObject({
			readOnlyHint: true,
			destructiveHint: false,
		});
		expect(byName.get("create_note")?.annotations).toMatchObject({
			readOnlyHint: false,
			destructiveHint: false,
			idempotentHint: false,
		});
		expect(byName.get("delete_note")?.annotations).toMatchObject({
			readOnlyHint: false,
			destructiveHint: true,
			idempotentHint: true,
		});
	});

	it("creates a note and returns structured content plus readable text", async () => {
		const response = await callTool("create_note", {
			id: "note-1",
			text: "Called Ali at Karachi Foods",
			category: "call",
		});
		expect(response.status).toBe(200);
		const body = await readBody(response);

		expect(body.result?.isError).not.toBe(true);
		expect(body.result?.structuredContent).toMatchObject({
			note: {
				id: "note-1",
				text: "Called Ali at Karachi Foods",
				category: "call",
			},
		});
		expect(resultText(body)).toContain("Created note note-1");
		expect(resultText(body)).toContain("Called Ali at Karachi Foods");
	});

	it("lists notes and returns an empty-store response when none exist", async () => {
		const response = await callTool("list_notes", {});
		expect(response.status).toBe(200);
		const body = await readBody(response);

		expect(body.result?.isError).not.toBe(true);
		expect(body.result?.structuredContent).toMatchObject({
			notes: [],
			count: 0,
			hasMore: false,
			truncated: false,
			invalidCount: 0,
		});
		expect(resultText(body)).toContain("No notes stored yet");
		expect(resultText(body)).toContain("create_note");
	});

	it("lists created notes newest-first with readable text", async () => {
		await callTool(
			"create_note",
			{ id: "old", text: "Old note", category: "meeting" },
			1,
		);
		await callTool(
			"create_note",
			{ id: "new", text: "New note", category: "call" },
			2,
		);

		const response = await callTool("list_notes", { limit: 10 }, 3);
		expect(response.status).toBe(200);
		const body = await readBody(response);
		const structured = body.result?.structuredContent as
			| { notes?: Array<{ id: string }>; count?: number; hasMore?: boolean }
			| undefined;

		expect(body.result?.isError).not.toBe(true);
		expect(structured?.count).toBe(2);
		expect(structured?.hasMore).toBe(false);
		expect(structured?.notes?.map((note) => note.id)).toEqual(["new", "old"]);
		expect(resultText(body)).toContain("[new]");
		expect(resultText(body)).toContain("[old]");
	});

	it("gets a note by id", async () => {
		await callTool(
			"create_note",
			{ id: "note-2", text: "Asked for a quote", category: "email" },
			1,
		);

		const response = await callTool("get_note", { id: "note-2" }, 2);
		expect(response.status).toBe(200);
		const body = await readBody(response);

		expect(body.result?.isError).not.toBe(true);
		expect(body.result?.structuredContent).toMatchObject({
			note: { id: "note-2", text: "Asked for a quote", category: "email" },
		});
		expect(resultText(body)).toContain("Note note-2");
	});

	it("returns a recoverable isError for a missing note", async () => {
		const response = await callTool("get_note", { id: "missing-note" });
		expect(response.status).toBe(200);
		const body = await readBody(response);

		expect(body.result?.isError).toBe(true);
		expect(resultText(body)).toContain('Note "missing-note" was not found');
		expect(resultText(body)).toContain("list_notes");
		expect(resultText(body)).toContain("create_note");
	});

	it("returns the verified validation shape for invalid create_note input", async () => {
		const response = await callTool("create_note", { text: "x" });
		expect(response.status).toBe(200);
		const body = await readBody(response);

		expect(body.error).toBeUndefined();
		expect(body.result?.isError).toBe(true);
		expect(resultText(body)).toContain("Input validation error");
		expect(resultText(body)).toContain("create_note");
		expect(resultText(body)).toContain("category");

		const list = await readBody(await callTool("list_notes", {}, 2));
		const structured = list.result?.structuredContent as { count?: number } | undefined;
		expect(structured?.count).toBe(0);
	});

	it("returns the verified validation shape for invalid list_notes limit", async () => {
		const response = await callTool("list_notes", { limit: 0 });
		expect(response.status).toBe(200);
		const body = await readBody(response);

		expect(body.error).toBeUndefined();
		expect(body.result?.isError).toBe(true);
		expect(resultText(body)).toContain("Input validation error");
		expect(resultText(body)).toContain("list_notes");
		expect(resultText(body)).toContain("limit");
	});

	it("rejects duplicate caller-supplied IDs without overwriting", async () => {
		await callTool(
			"create_note",
			{ id: "dup", text: "Original text", category: "call" },
			1,
		);
		const second = await callTool(
			"create_note",
			{ id: "dup", text: "Different text", category: "email" },
			2,
		);
		const secondBody = await readBody(second);

		expect(secondBody.result?.isError).toBe(true);
		expect(resultText(secondBody)).toContain('Note "dup" already exists');
		expect(resultText(secondBody)).toContain("get_note");

		const fetched = await readBody(await callTool("get_note", { id: "dup" }, 3));
		expect(fetched.result?.structuredContent).toMatchObject({
			note: { id: "dup", text: "Original text", category: "call" },
		});
	});

	it("deletes an existing note", async () => {
		await callTool(
			"create_note",
			{ id: "delete-me", text: "Delete me", category: "other" },
			1,
		);

		const response = await callTool("delete_note", { id: "delete-me" }, 2);
		expect(response.status).toBe(200);
		const body = await readBody(response);

		expect(body.result?.isError).not.toBe(true);
		expect(body.result?.structuredContent).toEqual({ id: "delete-me", deleted: true });
		expect(resultText(body)).toContain("Deleted note delete-me");
	});

	it("returns deleted:false for a missing note instead of an error", async () => {
		const response = await callTool("delete_note", { id: "missing-note" });
		expect(response.status).toBe(200);
		const body = await readBody(response);

		expect(body.result?.isError).not.toBe(true);
		expect(body.result?.structuredContent).toEqual({ id: "missing-note", deleted: false });
		expect(resultText(body)).toContain("was not found");
		expect(resultText(body)).toContain("list_notes");
		expect(resultText(body)).toContain("KV changes can take up to 60 seconds");
	});

	it("returns a clear validation error for invalid delete_note input", async () => {
		const response = await callTool("delete_note", {});
		expect(response.status).toBe(200);
		const body = await readBody(response);

		expect(body.error).toBeUndefined();
		expect(body.result?.isError).toBe(true);
		expect(resultText(body)).toContain("Input validation error");
		expect(resultText(body)).toContain("delete_note");
		expect(resultText(body)).toContain("id");
	});


	it("lists more than 100 stored notes through the MCP tool", async () => {
		for (let start = 0; start < 101; start += 25) {
			const batch: Promise<void>[] = [];
			for (let i = start; i < Math.min(start + 25, 101); i++) {
				const id = `mcp-bulk-${String(i).padStart(3, "0")}`;
				batch.push(
					env.NOTES.put(
						`note:${id}`,
						JSON.stringify({
							id,
							text: `MCP bulk note ${i}`,
							category: "other",
							createdAt: `2026-12-30T09:${String(Math.floor(i / 60)).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}.000Z`,
						}),
					),
				);
			}
			await Promise.all(batch);
		}

		const response = await callTool("list_notes", { limit: 100 }, 12);
		const body = await readBody(response);
		expect(body.error).toBeUndefined();
		expect(body.result?.isError).not.toBe(true);
		expect(body.result?.structuredContent).toMatchObject({
			count: 100,
			hasMore: true,
			truncated: false,
			invalidCount: 0,
		});
		const notes = (body.result?.structuredContent as { notes: Array<{ id: string }> }).notes;
		expect(notes).toHaveLength(100);
		expect(notes[0]?.id).toBe("mcp-bulk-100");
		expect(notes[99]?.id).toBe("mcp-bulk-001");
	});
});
