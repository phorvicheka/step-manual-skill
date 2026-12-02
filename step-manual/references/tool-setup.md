# Tool setup

| Problem | Do this |
| --- | --- |
| `node` is not found | Follow README.md, "For the agent: install", step 1. Or the user installs it from https://nodejs.org. |
| Packages do not install | Ask about a company proxy or npm mirror. Set it with `npm config`, as their IT says. |
| Browser download is blocked | Run setup again with `--browser=msedge` (or `--browser=chrome`). |
| MCP does not start | The skill still works: read selectors in the code and use `capture.mjs`. |

## Antigravity CLI (`agy`)

From Google's docs, read 2026-12-03:

- Install: https://antigravity.google/docs/getting-started?tab=cli . Sign in with the Google account that has the plan.
- Put this skill folder in `<project>/.agents/skills/step-manual/`, or in `~/.gemini/config/skills/step-manual/` for every project. Then run `/skills reload` and `/step-manual`.
- MCP servers are in `<project>/.agents/mcp_config.json`. Check with `/mcp`. `agy mcp list` did not show this file in version 1.5.22 (not signed in), so trust `/mcp`.
- Commands and MCP tools ask the user first. Keep it that way.
- `/browser` is another way to look at pages. The scripts here do not need it.

## Claude Code

Install the plugin, or put this folder in `<project>/.claude/skills/step-manual/`. Setup writes `.mcp.json` in the project only, and Claude Code asks the user to approve it.

## Where this comes from

The marking rules and the checks follow the `user-manual` skill (MIT, Copyright (c) 2026 phorvicheka). It is copied here so this folder works alone.

## Git

Setup writes `.agents/mcp_config.json` or `.mcp.json` in the project. Ask the user before committing either one.
