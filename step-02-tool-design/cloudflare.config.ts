import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "learn-mcp-step-02",
		compatibilityDate: "2026-12-30",
		entrypoint,
		env: {
			NOTES: bindings.kv({ id: "1dd4c8db563b4953a3315c08a6952827" }),
		},
	},
});
