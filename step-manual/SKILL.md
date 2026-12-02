---
name: step-manual
description: Makes a step-by-step user manual (PDF, Word) and slide deck (PPTX) from app screenshots with red numbered boxes, one or two systems side by side, in any languages. Use when someone needs a manual, a how-to deck, marked screenshots, or test data to fill empty screens for them.
---

# Step manual

Pictures, numbers and step text come from one file, `plan.json`, so they cannot disagree. `config.json` holds what the user told you about their systems.
`<base>` is the folder that holds this file. Use its full path in every command.

Speak the user's language. Ask the user only what you cannot find yourself, all in one message.

## 1. Ask first

Ask these before you open any code or screen:

1. Does the company allow this AI tool to see the internal app's code and screens? In Antigravity, also ask the user to check the data-use choice in Settings: by default Google may use what you share to improve its products.
2. Which 3 to 5 flows must be shown, and by when? Is each system a web page or a desktop program?
3. Which languages, and which comes first?
4. What is the address of each system, and is it a test system or a public site? Never guess it.
5. Do the systems connect? Which one sends what to which?
6. Are the screens filled, or is test data needed first?

**Done when:** all six have an answer. If the answer to 1 is no or unknown, stop there: the user takes pictures of fake data only after the company says yes.

## 2. Set up

If `node -v` fails, or this folder is not installed as a skill yet, first do the install part of [README.md](README.md). From the project root, run one of these. It installs what is missing and is safe to run again:

```
node <base>/scripts/setup.mjs --client=antigravity
node <base>/scripts/setup.mjs --client=claude
```

It makes the `step-manual/` work folder, which git ignores, and adds the Playwright MCP server. Tell the user to restart the agent if it says so. On any `NEED` line read [references/tool-setup.md](references/tool-setup.md). Then save the answers in `step-manual/config.json`, using [references/config-format.md](references/config-format.md). If the file already exists, show it to the user and ask only what changed.

**Done when:** the last line starts with `READY`, and the user agreed to `config.json`.

## 3. Fill empty screens (only if needed)

Follow [references/test-data.md](references/test-data.md). Change data only in a database the user confirmed is a test one, and only after the user approved the exact script.

Set `testData` to `"ready"` after that. No picture is taken while it is `"needed"`.

**Done when:** the user sees data on every screen of the chosen flows.

## 4. Write the plan

Write `step-manual/plan.json` using [references/plan-format.md](references/plan-format.md). Choose per picture:

- **The user has a picture** (or the system is a desktop program): use `shot` and `box`. Open the picture to find each box.
- **The agent takes it:** use `capture` and `selector`. Find selectors with Playwright MCP, or read them in the code. With MCP, only open pages and take snapshots: MCP has no write block and may open any site, so stay on the addresses in `config.json` and leave every save, send and delete button alone.

Set `"deck": false` on small detail steps. They stay in the PDF and leave the slides short.

**Done when:** every chosen flow has its slides, each with numbered steps in every language.

## 5. Take the pictures

Run inside `step-manual/`. Skip this step when every panel uses `shot`.

```
node <base>/scripts/capture.mjs login <system>
node <base>/scripts/capture.mjs
```

`login` opens a window where the user signs in. Never ask for a password in chat. A `blocked` request is one that could change data: allow it only when the user agrees, with a `writes` rule in `config.json`. If a site shows a robot check, stop and tell the user. Do not try to get past it.

**Done when:** every line says `OK`.

## 6. Build and look

```
node <base>/scripts/build.mjs
```

Open every image in `out/images/` and check: each box is on the right thing, the text is readable, and no real person's data shows. Then open the PDF, the Word file and the slides. Have a person read text in a language you cannot check.

**Done when:** you opened every image, and fixed each problem (a picture the agent took must be taken again with `capture.mjs`), then built again.

## 7. Hand over

Give the user `out/manual.pdf`, `out/manual.docx` and `out/slides.pptx`. Say what you did not check. Sending them to anyone is the user's job.
