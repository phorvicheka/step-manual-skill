#!/usr/bin/env node
// Prepares a project: work folder, packages, browser, and the Playwright MCP entry for the agent.
// node setup.mjs [--check] [--client=antigravity|claude|none] [--browser=chromium|msedge|chrome]
// Run from the project root. Safe to run again. Exit: 0 ready, 1 something is missing, 2 bad usage.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { BROWSERS, mergeMcp, playwrightMcp } from "./lib.mjs";

const DIR = "step-manual";
const PACKAGES = ["playwright@1", "sharp@0", "pptxgenjs@4", "docx@9", "@fontsource/noto-sans-khmer@5"];
const opt = { check: false, client: "none", browser: null };
for (const a of process.argv.slice(2)) {
  const m = /^--(client|browser)=(.+)$/.exec(a);
  if (a === "--check") opt.check = true;
  else if (m) opt[m[1]] = m[2];
  else { console.error(`unknown option ${a}`); process.exit(2); }
}
if (!["antigravity", "claude", "none"].includes(opt.client)) { console.error("--client: antigravity, claude or none"); process.exit(2); }

const settingsFile = path.join(DIR, "settings.json");
const saved = existsSync(settingsFile) ? JSON.parse(readFileSync(settingsFile, "utf8")) : {};
const browser = opt.browser ?? saved.browser ?? "chromium";
// Checked after the merge, because a saved value reaches a command line too.
if (!BROWSERS.includes(browser)) { console.error(`browser must be ${BROWSERS.join(", ")}`); process.exit(2); }
let missing = 0;
const ok = (m) => console.log(`OK    ${m}`);
const bad = (m) => { missing++; console.log(`NEED  ${m}`); };
const run = (cmd, args) => spawnSync(cmd, args, { cwd: DIR, stdio: "inherit", shell: process.platform === "win32" }).status === 0;

if (Number(process.versions.node.split(".")[0]) < 20) { bad(`Node 20 or newer (this is ${process.version}): https://nodejs.org`); process.exit(1); }
ok(`Node ${process.version}`);

if (!opt.check) {
  for (const d of ["raw", "auth", "out"]) mkdirSync(path.join(DIR, d), { recursive: true });
  // The whole folder holds screenshots and sign-in files, so git ignores all of it.
  writeFileSync(path.join(DIR, ".gitignore"), "*\n");
  if (!existsSync(path.join(DIR, "package.json"))) writeFileSync(path.join(DIR, "package.json"), `${JSON.stringify({ name: "step-manual-work", private: true }, null, 2)}\n`);
}

const has = (p) => existsSync(path.join(DIR, "node_modules", ...p.split("/"), "package.json"));
const names = PACKAGES.map((p) => p.slice(0, p.lastIndexOf("@")));
let absent = names.filter((p) => !has(p));
if (absent.length && !opt.check) {
  console.log(`...   installing ${absent.join(", ")}`);
  run("npm", ["install", "--no-fund", "--no-audit", ...PACKAGES.filter((_, i) => absent.includes(names[i]))]);
  absent = names.filter((p) => !has(p));
}
absent.length ? bad(`packages: ${absent.join(", ")} (npm may be blocked: ask the user about a company proxy)`) : ok("packages");

if (has("playwright")) {
  const { chromium } = createRequire(path.resolve(DIR, "package.json"))("playwright");
  const opens = async () => { try { const b = await chromium.launch(browser === "chromium" ? {} : { channel: browser }); await b.close(); return null; } catch (e) { return String(e.message).split("\n")[0]; } };
  let error = await opens();
  if (error && !opt.check && browser === "chromium") { console.log("...   downloading the browser"); run("npx", ["playwright", "install", "chromium"]); error = await opens(); }
  if (!error && !opt.check) writeFileSync(settingsFile, `${JSON.stringify({ browser }, null, 2)}\n`);
  error ? bad(`browser "${browser}" does not start: ${error}. On a PC that blocks the download, try --browser=msedge or --browser=chrome`) : ok(`browser ${browser}`);
}

const file = { antigravity: path.join(".agents", "mcp_config.json"), claude: ".mcp.json" }[opt.client];
if (file && !missing) {
  let config = {};
  if (existsSync(file)) {
    try { config = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, "") || "{}"); }
    catch { console.error(`STOP  ${file} is not valid JSON; fix it first, it was not touched`); process.exit(1); }
    const plainObject = (x) => x && typeof x === "object" && !Array.isArray(x);
    if (!plainObject(config) || (config.mcpServers !== undefined && !plainObject(config.mcpServers))) { console.error(`STOP  ${file} does not hold a JSON object; fix it first, it was not touched`); process.exit(1); }
  }
  const merged = mergeMcp(config, "playwright", playwrightMcp(process.platform, browser));
  if (!merged.changed) ok(`${file} already has a playwright server`);
  else if (opt.check) bad(`${file} has no playwright server`);
  else { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, `${JSON.stringify(merged.config, null, 2)}\n`); ok(`${file}: playwright added. Restart the agent to load it`); }
}
if (file && missing) console.log(`...   ${file} not changed: fix the missing things first`);
console.log(missing ? `${missing} thing(s) missing` : `READY in ${path.resolve(DIR)}`);
process.exit(missing ? 1 : 0);
