https://learn-mcp-step-02.noorbm20026.workers.dev/mcp

# Step 02 notes: Designing Good Tools

## What I built and how to run it

The Step 02 Notes MCP server for Stockroom, deployed as the Cloudflare Worker `learn-mcp-step-02` with the `NOTES` Workers KV binding and serving Streamable HTTP MCP at `/mcp`. It uses the same stateless `createMcpHandler(createServer)` pattern as Step 01, with strict TypeScript, Zod 4 schemas, clear tool descriptions and annotations, short readable text plus `structuredContent`, and recoverable error messages.

Four tools:

- `list_notes`: lists saved notes, newest first, with `limit` 1–100 (default 50), and reports `count`, `hasMore`, `truncated` and `invalidCount`.
- `get_note`: reads one note by exact `id`, returning a recoverable error with next steps when the note is missing or unreadable.
- `create_note`: creates a note with `text` (1–1000 characters), required `category` (`call`, `meeting`, `email`, `other`), and an optional caller-supplied `id` for best-effort duplicate prevention (an existing ID returns `isError: true` and is never overwritten).
- `delete_note`: deletes a note by exact `id`, returning `deleted: true` or `deleted: false` with a hint when no note has that ID.

Commands, run from `step-02-tool-design/`: `npm install`, `npm run dev`, `npm test`, `npm run typecheck`, `npm run build`, `npm run deploy`.

`README.md` in this folder belongs to the bootcamp and was left unchanged.

## Verification and client evidence

Deployment succeeded at `https://learn-mcp-step-02.noorbm20026.workers.dev/mcp`. Local checks passed: `npm test` (2 files, 31/31 tests), `npm run typecheck`, and `npm run build`. Both Claude and ChatGPT successfully called `list_notes` through the deployed server.

Evidence screenshots in this folder: `claude.png` (Claude calling `list_notes`) and `chatgpt.png` (ChatGPT calling `list_notes`).

## Reflection

- What I learned: I learned how to design MCP tools with clear descriptions, input validation, error handling and structured outputs. I also learned how to store notes using Cloudflare Workers KV and connect an MCP server to Claude and ChatGPT.
- What was difficult and how I got past it: Testing the deployed MCP server was difficult because I initially had problems with PowerShell and JSON requests. I overcame this by using Node.js fetch to test the server and verify all four tools.
- What I want to learn next: I want to learn how to build more advanced MCP servers, connect them to databases and create useful MCP Apps for real-world users.
