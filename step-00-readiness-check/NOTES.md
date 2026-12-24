# Step 00: Readiness check notes

I worked with OpenCode using free models instead of Claude Code, with Claude Free, ChatGPT Free and GitHub Desktop for Git.

## Tool versions

- `node`: v26.15.0 (meets the 24.22.1+ requirement)
- `npm`: 11.21.3 (run as `npm.cmd`; PowerShell's `npm.ps1` is blocked by execution policy on this machine)
- `git`: 2.56.1.windows.2
- `npx cf`: confirmed printing a version in Check 2 (ChatGPT)
- `python`: 3.14.11 (used to run the two skills' self-tests)

## Completed setup and self-tests

- Checks 1–6 were completed in ChatGPT and are not repeated here.
- Fork cloned locally: `origin` = `https://github.com/noor-pycodes/learn-mcp.git`, `upstream` = `https://github.com/panaversity/learn-mcp.git`.
- The `build-mcp-server` skill was started in OpenCode and answered the deployment-model question: a remote HTTP MCP server (`/mcp` on Cloudflare Workers) that Claude and ChatGPT reach over the internet, with no files edited.
- In OpenCode, Claude's plan-before-acting, command approval/refusal and "never commit or push" rules were exercised; GitHub Desktop shows no commit I didn't make myself.
- The four Windows bugs from issue #42 were fixed in `skills/` and `.claude/skills/`, and both skill ZIPs were rebuilt from the updated files. Both self-tests passed from the repository root:
  - `work-checker`: 38/38 passed
  - `practice-questions`: 29/29 passed

## Claude-specific setup still unmet (not passed)

- The Claude project has instructions telling Claude never to commit or push, but the free plan could not connect my local `learn-mcp` folder to it. Step 00 README line 226 offers the fallback: take the same Check 7 test in the **Code** tab of Claude Desktop with the `learn-mcp` folder open and the "never commit" rule in the first message.
- Skills still to install on my Claude account: Anthropic's `mcp-server-dev` plugin under **Customize → Plugins**, and the rebuilt `skills/work-checker-skill.zip` and `skills/practice-questions-skill.zip` under **Customize → Skills** (Claude project threads do not load `.claude/skills/` automatically).
- The permissions, folders and accounts audit in a Claude thread is still to do.

| Check | Passed? | What I read |
| --- | --- | --- |
| 1. Git and GitHub | Yes (ChatGPT) | Step 00 check 1; passed without extra reading. Final `NOTES.md` commit, `step-00-done` tag and push still to do in GitHub Desktop. |
| 2. The terminal | Yes (ChatGPT) | Step 00 check 2; passed without extra reading. Versions measured locally: `node` v26.15.0, `npm` 11.21.3, `git` 2.56.1.windows.2. |
| 3. Reading TypeScript | Yes (ChatGPT) | Step 00 check 3; passed without extra reading. |
| 4. HTTP, JSON and APIs | Yes (ChatGPT) | Step 00 check 4; passed without extra reading. |
| 5. SQL basics | Yes (ChatGPT) | Step 00 check 5; passed without extra reading. |
| 6. Keeping secrets safe | Yes (ChatGPT) | Step 00 check 6 and `.gitignore` lines 12–14 (`.dev.vars`, `.dev.vars.*`, `!.dev.vars.example`); local file `.dev.vars`, production command `cf workers secrets update NEON_URL`, and rotate a key exposed in a public fork first. |
| 7. Working with Claude in a Claude project | Not passed — OpenCode setup done, Claude-specific requirements unmet | Step 00 check 7 and build instruction 2; in OpenCode I used the `build-mcp-server` skill (remote HTTP server over HTTP), planned before acting, approved/refused commands, and made no commits myself. Still unmet in Claude: connecting the local `learn-mcp` folder to the project (free-plan limit; Code tab fallback), installing the `mcp-server-dev` plugin and uploading the two rebuilt skill ZIPs to my Claude account, and the permissions/folders/accounts audit. |

## Reflection

- What I learned: I learned how to check my development environment, run self-tests, and keep secrets out of GitHub.
- What I found difficult: The most challenging part was fixing the Windows script issues and verifying that both self-tests passed.
- My focus for Step 01: I want to understand how the MCP server works and complete each task before moving to the next one.
