// Shared by capture.mjs and build.mjs: both run inside the work folder that setup.mjs made.
import { createRequire } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { BROWSERS, planProblems } from "./lib.mjs";

export const stop = (msg, code = 2) => { console.error(`STOP  ${msg}`); process.exit(code); };

export function need(name) {
  try { return createRequire(path.join(process.cwd(), "package.json"))(name); }
  catch (e) { stop(`cannot load "${name}" (${e.code ?? e.message}): run setup.mjs, then run this inside the work folder`); }
}

function readJson(file) {
  if (!existsSync(file)) stop(`${path.resolve(file)} not found`);
  try { return JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, "")); } catch (e) { return stop(`${file}: ${e.message}`); }
}

export const readConfig = () => readJson("config.json");

/** The plan and the config, or a stop that lists every problem in both. */
export function readPlan() {
  const config = readConfig(), plan = readJson("plan.json");
  const problems = planProblems(plan, config);
  if (problems.length) stop(`${problems.length} problem(s):\n  - ${problems.join("\n  - ")}`);
  return { plan, config };
}

export function browserName() {
  const b = readJson("settings.json").browser;
  return BROWSERS.includes(b) ? b : stop(`settings.json: browser must be ${BROWSERS.join(", ")}`);
}
export const launchOptions = () => { const b = browserName(); return b === "chromium" ? {} : { channel: b }; };
