# Step 01 notes: Hello World: A Minimal Remote MCP Server on Cloudflare

Live server: https://learn-mcp-step-01.noorbm20026.workers.dev/mcp
Route: On my own
Hours: in class 0 · at home 4–5 · total 4–5

## What I built and how to run it

A minimal remote MCP server for Stockroom, deployed as the Cloudflare Worker `learn-mcp-step-01` and serving Streamable HTTP MCP at `/mcp`. It exposes two read-only tools written in strict TypeScript with Zod 4 input and output schemas:

- `greet`: required `name` (1–100 characters), returns `Hello, <name>!` as text and `{ "greeting": "..." }` in `structuredContent`.
- `get_time`: optional IANA `timezone` (defaults to `UTC`), returns the current date and time as text and `{ "timezone": "...", "time": "..." }` in `structuredContent`, or a clear recoverable error for an unknown time zone.

`src/index.ts` forwards every request to `mcpHandler` from `src/mcp.ts`; `src/mcp.ts` builds the stateless `createMcpHandler` once at module level with a factory that creates a fresh `McpServer` and registers the tools for every request. Nothing from a request is kept in module scope. There is no auth, KV, D1, database or secret in this step.

Commands, run from `step-01-hello-world/`:

- `npm install` — install pinned dependencies
- `npm run dev` — local Worker via `cf dev` (prints a local URL; MCP endpoint is `<local-url>/mcp`)
- `npm run typecheck` — `cf workers types && tsc` (type-check only, `noEmit`)
- `npm test` — Vitest with `@cloudflare/vitest-plugin`, running in the Workers runtime
- `npm run build` — `cf build`
- `npm run deploy` — `cf deploy`, which prints the public `/mcp` URL

`README.md` in this folder belongs to the bootcamp and was left unchanged.

## My implementation decisions

- **Stateless by construction.** `createMcpHandler(createServer)` is created once at module level in `src/mcp.ts`, and `createServer()` builds a new `McpServer` per request. `test/mcp.test.ts` sends 20 concurrent `greet` calls with different names and checks that every response contains its own name, proving no request state leaks between calls.
- **MCP SDK v2 and the stateless handler.** Used `@modelcontextprotocol/server` 2.6.0 with `agents` 0.38.1 (`createMcpHandler` from `agents/mcp/server`), not the v1 `@modelcontextprotocol/sdk` or the deprecated `McpAgent` class.
- **Standard Vite instead of `vite-plus`.** `cf init`'s default `vite-plus` native binary (`@voidzero-dev/vite-plus-win32-x64-msvc`) is blocked on this Windows machine by Application Control, so the project uses standard `vite` 8.4.6 with `@cloudflare/vite-plugin` 2.2.3 and `vitest` 5.1.2 with `@cloudflare/vitest-plugin` 1.13.2.
- **No observability block.** Left out the observability block that `cf init` generated so no paid usage is enabled; Step 01 runs on the Cloudflare Workers Free plan.
- **Response parsing.** Removed `responseMode: "json"` because the handler warned about it; `test/mcp.test.ts` parses either a JSON body or an SSE `data:` frame.
- **UTC compatibility date, no `nodejs_compat`.** `cloudflare.config.ts` sets `compatibilityDate: "2026-12-25"` (the UTC date when the step was scaffolded) with no `nodejs_compat` flag, because Node.js compatibility is on by default from 2026-08-04.
- **Time-zone validation fix in `src/tools.ts`.** `workerd`'s `Intl` rejects `timeZoneName: "short"` together with `dateStyle`/`timeStyle` (`Invalid option : option`), which initially made even `UTC` fail with "Unknown IANA time zone". The tool now validates the IANA zone with `new Intl.DateTimeFormat("en-GB", { timeZone: zone })` separately and formats with `dateStyle: "medium"` and `timeStyle: "long"` without `timeZoneName`, so real invalid zones get the intended recoverable error.
- **No secrets.** Step 01 needs no credentials in the Worker, so there is no `.dev.vars` or `.dev.vars.example`.

## Testing with MCP Inspector, Claude and ChatGPT

- **Local type-check, tests and build:** `npm run typecheck`, `npm test` (1 test, 20 concurrent `greet` calls passed) and `npm run build` all passed.
- **MCP Inspector (local):** With `npm run dev` running at `http://localhost:5173/`, `tools/list` against `http://localhost:5173/mcp` returned `greet` and `get_time` with their Zod 4 schemas and annotations. `greet` with `name=Stockroom` returned `Hello, Stockroom!`; `get_time` with `timezone=Asia/Karachi` and with no arguments (UTC) returned the current time; `get_time` with `timezone=Mars/Olympus` returned `Unknown IANA time zone "Mars/Olympus". Try a name such as Asia/Karachi, America/New_York or UTC.` with `isError: true`.
- **MCP Inspector (deployed):** Connection and tool tests passed against `https://learn-mcp-step-01.noorbm20026.workers.dev/mcp`.
- **Claude:** Connected as a custom connector; `greet` and `get_time` passed.
- **ChatGPT:** Connected as a custom MCP server (Plugins); `greet` and `get_time` passed.
- **Screenshots in this folder:** `claude.png` and `chatgpt.png`, showing the model calling `greet` in Claude and ChatGPT.

## Practice

Practice: 1 B, 2 D, 3 A, 4 C, 5 A, 6 C, 7 B, 8 D, 9 B, 10 C, 11 D, 12 C, 13 A, 14 A, 15 D

## Reflection

- What I learned: I learned how to build and deploy a remote MCP server on Cloudflare Workers, create MCP tools, and connect the server to Claude and ChatGPT.
- What was hard, and how I got past it: Setting up the development environment on Windows and fixing the time-zone formatting issue were challenging. I worked through the errors and tested the fixes.
- What I will learn next on my own: I want to learn how MCP authentication works and how to build secure multi-tenant MCP servers.
