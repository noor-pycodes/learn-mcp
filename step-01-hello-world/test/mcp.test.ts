import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

type ToolCallBody = {
	result?: {
		content?: Array<{ type: string; text?: string }>;
		structuredContent?: { greeting?: string };
	};
};

function callGreet(id: number, name: string): Promise<Response> {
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
				params: { name: "greet", arguments: { name } },
			}),
		}),
	);
}

// Streamable HTTP may reply with JSON or an SSE frame carrying the JSON-RPC result.
async function readResult(response: Response): Promise<ToolCallBody> {
	const text = await response.text();
	const dataLine = text
		.split("\n")
		.find((line) => line.startsWith("data: "));
	return JSON.parse(dataLine ? dataLine.slice(6) : text) as ToolCallBody;
}

it("keeps 20 concurrent greet calls isolated from one another", async () => {
	const names = Array.from({ length: 20 }, (_, i) => `Visitor-${i}`);
	const responses = await Promise.all(names.map((name, i) => callGreet(i + 1, name)));

	const greetings = await Promise.all(
		responses.map(async (response, i) => {
			expect(response.status).toBe(200);
			const body = await readResult(response);
			expect(body.result?.structuredContent?.greeting).toContain(names[i]);
			return body.result?.content?.[0]?.text ?? "";
		}),
	);

	for (const [i, greeting] of greetings.entries()) {
		expect(greeting).toContain(names[i]);
	}
});
