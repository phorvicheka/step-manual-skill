# step-manual

Turns app screens into a user manual (PDF and Word) and slides (PowerPoint), with red numbered boxes. It can show one app, or two connected apps side by side, in any languages.

You do not need to set anything up by hand. Your AI agent does it and asks you when it needs an answer.

## Start: paste one prompt

1. Unzip `step-manual-skill.zip`.
2. Open your AI agent (Antigravity CLI `agy`, Claude Code, or another agent that can run commands) in your project folder.
3. Paste this prompt, with your own path to the unzipped folder:

```
I unzipped a skill here: <PATH TO THE step-manual FOLDER>
Read its README.md section "For the agent: install", then do it for this project.
After that, read its SKILL.md and follow it from step 1.
Tell me in short what you will install before you install it.
Ask me every question you need. Never guess a server address, and never use production data.
```

## Try it first on a safe page

No internal app, no sign-in, about 10 minutes:

```
Use the step-manual skill. Make a 1-page sample manual for the public page https://example.com,
in English and Khmer. Put box 1 on the title and box 2 on the link. Then show me the PDF and the slides.
```

## Then your own case

Before this, check that your company allows AI tools to see the app.

```
Use the step-manual skill for my case:
- System A: <name>, test address <http://...>. System B: <name>, test address <http://...>.
- A sends <what> to B. Show A and B side by side on one slide.
- The screens are empty in the test system, so plan the test data first. Use fake data only.
- Languages: Khmer and English. Start with this one flow: <flow>.
Ask me what you are not sure about, and show me the plan before you take any picture.
```

Already have screenshots? Say: `I have the pictures in <folder>. Do not open my app, just add the boxes and make the files.`

## For the agent: install

Tell the user what you will install, and wait for a yes before each install that is not yet on the computer.

1. **Node.js 20 or newer.** Check `node -v`. When it is missing: Windows `winget install OpenJS.NodeJS.LTS` (no `winget`: the user runs the installer from https://nodejs.org), macOS `brew install node`, Linux the package manager. The user opens a new terminal after it. No pandoc, LibreOffice, Python or Microsoft Office is needed.
2. **The skill.** Copy the whole `step-manual` folder, then check that `SKILL.md` is directly inside the new folder:
   - Antigravity: `<project>/.agents/skills/step-manual/`. Then the user runs `/skills reload`.
   - Claude Code: `<project>/.claude/skills/step-manual/`. Then the user restarts it.
   - Another agent: leave it where it is, and read `SKILL.md` from there.
3. **Everything else.** From the project root, with the new folder's path: `node <folder>/scripts/setup.mjs --client=antigravity` (or `--client=claude`, or `--client=none`). It installs the packages and the browser, and adds the Playwright MCP server. When it prints `NEED`, read `references/tool-setup.md`.
4. **Check.** `node <folder>/scripts/selftest.mjs` prints `selftest: ok`, and setup ends with `READY`. Ask the user to restart the agent once, so it loads the MCP server. The skill also works without MCP.

Keep the agent's permission questions switched on.

## What has been tested

Windows 10 and Linux, with fake apps and one public page. The files opened in real PowerPoint and Word. Not tested: a real company sign-in, macOS, and a full run inside Antigravity CLI.

License: MIT, see `LICENSE`.
