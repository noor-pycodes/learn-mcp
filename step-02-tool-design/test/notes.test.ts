import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { createNote, deleteNote, getNote, listNotes, noteKey } from "../src/notes.ts";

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

async function putRawNote(key: string, value: unknown): Promise<void> {
	await env.NOTES.put(key, JSON.stringify(value));
}

describe("notes storage helpers", () => {
	beforeEach(async () => {
		await clearNotes();
	});

	it("creates and retrieves a note", async () => {
		const created = await createNote(env.NOTES, {
			id: "note-1",
			text: "Called Ali at Karachi Foods",
			category: "call",
		});

		expect(created.status).toBe("created");
		if (created.status !== "created") return;
		expect(created.note).toMatchObject({
			id: "note-1",
			text: "Called Ali at Karachi Foods",
			category: "call",
		});
		expect(new Date(created.note.createdAt).toISOString()).toBe(created.note.createdAt);

		const fetched = await getNote(env.NOTES, "note-1");
		expect(fetched).toEqual({ status: "ok", note: created.note });
	});

	it("generates an id when createNote id is omitted", async () => {
		const created = await createNote(env.NOTES, {
			text: "Sent price list",
			category: "email",
		});

		expect(created.status).toBe("created");
		if (created.status !== "created") return;
		expect(created.note.id.length).toBeGreaterThan(0);
		expect(created.note.text).toBe("Sent price list");

		const fetched = await getNote(env.NOTES, created.note.id);
		expect(fetched.status).toBe("ok");
	});

	it("lists an empty store", async () => {
		const result = await listNotes(env.NOTES, 50);
		expect(result).toEqual({
			notes: [],
			count: 0,
			hasMore: false,
			truncated: false,
			invalidCount: 0,
		});
	});

	it("lists notes newest-first and respects limit", async () => {
		await putRawNote(noteKey("old"), {
			id: "old",
			text: "Old note",
			category: "meeting",
			createdAt: "2026-12-30T10:00:00.000Z",
		});
		await putRawNote(noteKey("new"), {
			id: "new",
			text: "New note",
			category: "call",
			createdAt: "2026-12-30T12:00:00.000Z",
		});
		await putRawNote(noteKey("mid"), {
			id: "mid",
			text: "Middle note",
			category: "other",
			createdAt: "2026-12-30T11:00:00.000Z",
		});

		const result = await listNotes(env.NOTES, 2);
		expect(result.count).toBe(2);
		expect(result.hasMore).toBe(true);
		expect(result.truncated).toBe(false);
		expect(result.invalidCount).toBe(0);
		expect(result.notes.map((note) => note.id)).toEqual(["new", "mid"]);
	});

	it("deletes an existing note and reports missing after deletion", async () => {
		await createNote(env.NOTES, { id: "delete-me", text: "Delete me", category: "other" });

		const deleted = await deleteNote(env.NOTES, "delete-me");
		expect(deleted).toEqual({ status: "deleted" });

		const fetched = await getNote(env.NOTES, "delete-me");
		expect(fetched).toEqual({ status: "missing" });
	});

	it("reports deleting a non-existing note as missing", async () => {
		const result = await deleteNote(env.NOTES, "no-such-note");
		expect(result).toEqual({ status: "missing" });
	});

	it("rejects duplicate caller-supplied IDs without overwriting", async () => {
		const first = await createNote(env.NOTES, {
			id: "same-id",
			text: "Original text",
			category: "call",
		});
		const second = await createNote(env.NOTES, {
			id: "same-id",
			text: "Different text",
			category: "email",
		});

		expect(first.status).toBe("created");
		expect(second.status).toBe("exists");
		if (second.status !== "exists") return;
		expect(second.note.text).toBe("Original text");
		expect(second.note.category).toBe("call");
	});

	it("reports invalid JSON stored in KV", async () => {
		await env.NOTES.put(noteKey("bad-json"), "{not json");

		const result = await getNote(env.NOTES, "bad-json");
		expect(result.status).toBe("invalid");
		if (result.status !== "invalid") return;
		expect(result.reason).toContain("not valid JSON");
	});

	it("reports schema-invalid stored notes", async () => {
		await putRawNote(noteKey("bad-shape"), {
			id: "bad-shape",
			text: "",
			category: "call",
			createdAt: "2026-12-30T10:00:00.000Z",
		});

		const result = await getNote(env.NOTES, "bad-shape");
		expect(result).toEqual({
			status: "invalid",
			reason: "the stored value does not match the note schema",
		});
	});

	it("reports stored note ID that does not match its KV key", async () => {
		await putRawNote(noteKey("actual-key"), {
			id: "different-id",
			text: "Mismatched id",
			category: "meeting",
			createdAt: "2026-12-30T10:00:00.000Z",
		});

		const result = await getNote(env.NOTES, "actual-key");
		expect(result).toEqual({
			status: "invalid",
			reason: "the stored note ID does not match its KV key",
		});
	});

	it("skips invalid stored entries during listNotes and counts them", async () => {
		await putRawNote(noteKey("good"), {
			id: "good",
			text: "Good note",
			category: "email",
			createdAt: "2026-12-30T10:00:00.000Z",
		});
		await env.NOTES.put(noteKey("broken"), "{not json");

		const result = await listNotes(env.NOTES, 50);
		expect(result.notes.map((note) => note.id)).toEqual(["good"]);
		expect(result.count).toBe(1);
		expect(result.invalidCount).toBe(1);
		expect(result.hasMore).toBe(false);
		expect(result.truncated).toBe(false);
	});

	it("paginates across multiple KV list pages (test-only KV stub)", async () => {
		const pages = [
			{
				keys: [{ name: "note:a" }, { name: "note:b" }],
				list_complete: false as const,
				cursor: "cursor-1",
				cacheStatus: null,
			},
			{
				keys: [{ name: "note:c" }],
				list_complete: true as const,
				cacheStatus: null,
			},
		];
		let pageIndex = 0;
		const kv = {
			async list(options?: { prefix?: string; cursor?: string | null }) {
				expect(options?.prefix).toBe("note:");
				if (pageIndex === 1) expect(options?.cursor).toBe("cursor-1");
				const page = pages[pageIndex++];
				return page;
			},
			async get(requested: string[] | string) {
				if (Array.isArray(requested)) {
					return new Map<string, string | null>([
						[
							"note:a",
							JSON.stringify({ id: "a", text: "A", category: "call", createdAt: "2026-12-30T10:00:00.000Z" }),
						],
						[
							"note:b",
							JSON.stringify({ id: "b", text: "B", category: "meeting", createdAt: "2026-12-30T11:00:00.000Z" }),
						],
						[
							"note:c",
							JSON.stringify({ id: "c", text: "C", category: "email", createdAt: "2026-12-30T12:00:00.000Z" }),
						],
					]);
				}
				return null;
			},
		} as unknown as KVNamespace;

		const result = await listNotes(kv, 10);
		expect(pageIndex).toBe(2);
		expect(result.count).toBe(3);
		expect(result.truncated).toBe(false);
		expect(result.hasMore).toBe(false);
		expect(result.notes.map((note) => note.id)).toEqual(["c", "b", "a"]);
	});

	it("lists 101 real notes without a bulk-get error", async () => {
		for (let start = 0; start < 101; start += 25) {
			const batch: Promise<void>[] = [];
			for (let i = start; i < Math.min(start + 25, 101); i++) {
				const id = `bulk-${String(i).padStart(3, "0")}`;
				batch.push(
					putRawNote(noteKey(id), {
						id,
						text: `Bulk note ${i}`,
						category: "other",
						createdAt: `2026-12-30T10:${String(Math.floor(i / 60)).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}.000Z`,
					}),
				);
			}
			await Promise.all(batch);
		}

		const result = await listNotes(env.NOTES, 200);
		expect(result.count).toBe(101);
		expect(result.notes).toHaveLength(101);
		expect(result.hasMore).toBe(false);
		expect(result.truncated).toBe(false);
		expect(result.invalidCount).toBe(0);
		expect(result.notes[0]?.id).toBe("bulk-100");
		expect(result.notes[100]?.id).toBe("bulk-000");
	});

	it("fetches more than 100 keys in separate batches and combines results", async () => {
		const keys = Array.from({ length: 101 }, (_, i) => `note:batch-${String(i).padStart(3, "0")}`);
		const batchSizes: number[] = [];
		const kv = {
			async list() {
				return {
					keys: keys.map((name) => ({ name })),
					list_complete: true,
					cacheStatus: null,
				};
			},
			async get(requested: string[] | string) {
				if (Array.isArray(requested)) {
					batchSizes.push(requested.length);
					expect(requested.length).toBeLessThanOrEqual(100);
					return new Map<string, string | null>(
						requested.map((key, index) => {
							const id = key.slice("note:".length);
							const createdAt = `2026-12-30T10:00:${String(index % 60).padStart(2, "0")}.${String(batchSizes.length).padStart(3, "0")}Z`;
							return [
								key,
								JSON.stringify({
									id,
									text: `Note ${id}`,
									category: "call",
									createdAt,
								}),
							];
						}),
					);
				}
				return null;
			},
		} as unknown as KVNamespace;

		const result = await listNotes(kv, 200);
		expect(batchSizes).toEqual([100, 1]);
		expect(result.count).toBe(101);
		expect(result.notes).toHaveLength(101);
		expect(result.hasMore).toBe(false);
		expect(result.truncated).toBe(false);
		expect(result.invalidCount).toBe(0);
		expect(new Set(result.notes.map((note) => note.id)).size).toBe(101);
	});

	it("counts invalid records across batches and ignores missing values", async () => {
		const keys = Array.from({ length: 101 }, (_, i) => `note:item-${String(i).padStart(3, "0")}`);
		const kv = {
			async list() {
				return {
					keys: keys.map((name) => ({ name })),
					list_complete: true,
					cacheStatus: null,
				};
			},
			async get(requested: string[] | string) {
				if (Array.isArray(requested)) {
					return new Map<string, string | null>(
						requested.map((key) => {
							const id = key.slice("note:".length);
							if (id === "item-000") return [key, null];
							if (id === "item-100") return [key, "{not json"];
							return [
								key,
								JSON.stringify({
									id,
									text: `Note ${id}`,
									category: "meeting",
									createdAt: "2026-12-30T10:00:00.000Z",
								}),
							];
						}),
					);
				}
				return null;
			},
		} as unknown as KVNamespace;

		const result = await listNotes(kv, 200);
		expect(result.count).toBe(99);
		expect(result.notes).toHaveLength(99);
		expect(result.invalidCount).toBe(1);
		expect(result.hasMore).toBe(false);
		expect(result.truncated).toBe(false);
		expect(result.notes.some((note) => note.id === "item-000")).toBe(false);
		expect(result.notes.some((note) => note.id === "item-100")).toBe(false);
	});

	it("keeps safety-cap truncation behaviour correct", async () => {
		let listCalls = 0;
		const kv = {
			async list(options?: { prefix?: string; cursor?: string | null }) {
				expect(options?.prefix).toBe("note:");
				listCalls++;
				if (listCalls < 20) {
					return {
						keys: [{ name: `note:cap-${String(listCalls).padStart(2, "0")}` }],
						list_complete: false,
						cursor: `cursor-${listCalls}`,
						cacheStatus: null,
					};
				}
				return {
					keys: [{ name: "note:cap-20" }],
					list_complete: false,
					cursor: "cursor-20",
					cacheStatus: null,
				};
			},
			async get(requested: string[] | string) {
				if (Array.isArray(requested)) {
					return new Map<string, string | null>(
						requested.map((key) => {
							const id = key.slice("note:".length);
							return [
								key,
								JSON.stringify({
									id,
									text: `Note ${id}`,
									category: "email",
									createdAt: "2026-12-30T10:00:00.000Z",
								}),
							];
						}),
					);
				}
				return null;
			},
		} as unknown as KVNamespace;

		const result = await listNotes(kv, 5);
		expect(listCalls).toBe(20);
		expect(result.count).toBe(5);
		expect(result.notes).toHaveLength(5);
		expect(result.truncated).toBe(true);
		expect(result.hasMore).toBe(true);
		expect(result.invalidCount).toBe(0);
	});

	it("batch kv.get returns a Map with null for missing keys", async () => {
		const values = await env.NOTES.get(["note:missing-a", "note:missing-b"], "text");
		expect(values).toBeInstanceOf(Map);
		expect(values.get("note:missing-a")).toBeNull();
		expect(values.get("note:missing-b")).toBeNull();
	});

	it("listNotes treats missing batch-get values as missing (not invalid)", async () => {
		const keys = ["note:a", "note:b"];
		const kv = {
			async list() {
				return {
					keys: keys.map((name) => ({ name })),
					list_complete: true,
					cacheStatus: null,
				};
			},
			async get(requested: string[] | string) {
				if (Array.isArray(requested)) {
					return new Map<string, string | null>([
						["note:a", null],
						["note:b", null],
					]);
				}
				return null;
			},
		} as unknown as KVNamespace;

		const result = await listNotes(kv, 50);
		expect(result).toEqual({
			notes: [],
			count: 0,
			hasMore: false,
			truncated: false,
			invalidCount: 0,
		});
	});
});
