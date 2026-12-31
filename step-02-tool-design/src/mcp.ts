import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { registerTools } from "./tools.ts";

export function createServer(): McpServer {
	const server = new McpServer({
		name: "learn-mcp-step-02",
		version: "1.0.0",
	});
	registerTools(server);
	return server;
}

// Built once at module level; the factory gives every request a fresh McpServer.
export const mcpHandler = createMcpHandler(createServer);
