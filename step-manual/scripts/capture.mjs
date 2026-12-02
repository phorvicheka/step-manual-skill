#!/usr/bin/env node
// Takes the plan's screenshots from running test systems. Run inside the work folder.
//   node capture.mjs login <system>      the user signs in by hand; only the session is saved
//   node capture.mjs [--slide <id>]...   takes the shots
// Exit: 0 all saved, 1 a shot failed, 2 stopped before starting.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { lookup } from "node:dns/promises";
import { coverSvg, hostProblem, isPrivate, leftovers, pageUrl, panelKey, requestAllowed, writeRules } from "./lib.mjs";
import { launchOptions, need, readConfig, readPlan, stop } from "./work.mjs";

const { chromium } = need("playwright");
const argv = process.argv.slice(2);
const authFile = (s) => path.join("auth", `${s}.json`);

if (argv[0] === "login") {
  const system = readConfig().systems?.[argv[1]];
  if (!/^[a-z0-9-]+$/.test(argv[1] ?? "") || !system) stop(`login: no system "${argv[1]}" in config.json`);
  if (system.kind !== "test") stop("login works only for a test system");
  const problem = hostProblem(argv[1], system);
  if (problem) stop(problem);
  const browser = await chromium.launch({ ...launchOptions(), headless: false });
  const context = await browser.newContext({ viewport: null });
  const page = await context.newPage();
  await page.goto(system.base);
  console.log("Sign in in the window that opened. When you are in, CLOSE THE TAB (not the whole window).");
  let state = null;
  // The session is read while the tab is open, because a closed window cannot be read.
  const timer = setInterval(() => context.storageState().then((s) => { state = s; }, () => {}), 1000);
  await page.waitForEvent("close", { timeout: 0 });
  clearInterval(timer);
  state = await context.storageState().catch(() => state);
  await browser.close().catch(() => {});
  if (!state) stop("no session could be read: sign in again and close only the tab", 1);
  mkdirSync("auth", { recursive: true });
  writeFileSync(authFile(argv[1]), JSON.stringify(state), { mode: 0o600 });
  console.log(`OK    session saved for ${argv[1]}`);
  process.exit(0);
}

const { plan, config } = readPlan();
if (config.testData === "needed") stop('config.json says testData is "needed": make the test data first, then set it to "ready"');
const only = [];
for (let i = 0; i < argv.length; i++) { if (argv[i] === "--slide" && argv[i + 1]) only.push(argv[++i]); else stop(`unknown option ${argv[i]}`); }
const jobs = plan.flows.flatMap((f) => f.slides ?? []).flatMap((s) => s.panels.map((p, i) => ({ slide: s.id, i, p }))).filter((j) => j.p.capture);
const picked = jobs.filter((j) => !only.length || only.includes(j.slide));
for (const id of only) if (!jobs.some((j) => j.slide === id)) stop(`--slide ${id}: no slide with "capture" has this id`);
if (!picked.length) stop("no panel has \"capture\"");
for (const name of new Set(picked.map((j) => j.p.system))) { const pr = hostProblem(name, config.systems[name]); if (pr) stop(pr); }

const sharp = need("sharp");
const SCALE = 2;
const marksFile = path.join("raw", "marks.json");
const found = existsSync(marksFile) ? JSON.parse(readFileSync(marksFile, "utf8")) : {};
const ACTIONS = {
  click: (p, v) => p.locator(v).click(),
  fill: (p, v) => p.locator(v.selector).fill(v.value),
  select: (p, v) => p.locator(v.selector).selectOption(v.value),
  press: (p, v) => p.keyboard.press(v),
  wait: (p, v) => p.locator(v).waitFor(),
};
const browser = await chromium.launch(launchOptions());
let failed = 0;

for (const { slide, i, p } of picked) {
  const label = `${slide}-${i + 1}`;
  const system = config.systems[p.system];
  const origin = new URL(system.base).origin;
  const context = await browser.newContext({
    baseURL: system.base, viewport: system.viewport ?? { width: 1280, height: 800 }, deviceScaleFactor: SCALE,
    serviceWorkers: "block", storageState: system.kind === "test" && existsSync(authFile(p.system)) ? authFile(p.system) : undefined,
  });
  const blocked = new Set();
  try {
    // Page loads are answered by this script, so the browser cannot see that a private test host may use other private servers.
    const host = new URL(origin).hostname.replace(/^\[|\]$/g, "");
    const inside = system.kind === "test" && await lookup(host, { all: true }).then((all) => all.length > 0 && all.every((a) => isPrivate(a.address)), () => false);
    if (inside) for (const name of ["local-network-access", "local-network", "loopback-network"]) await context.grantPermissions([name], { origin }).catch(() => {});
    const rules = writeRules(system);
    const escaped = new Set(), stopped = new WeakSet();
    await context.route("**/*", async (route) => {
      const r = route.request();
      // A new window has no frame yet, so it counts as a page of its own.
      let inner = false;
      try { inner = !!r.frame().parentFrame(); } catch { /* new window */ }
      const leaves = r.isNavigationRequest() && !inner && new URL(r.url()).origin !== origin;
      if (!leaves && requestAllowed(r.method(), r.url(), rules)) {
        if (!r.isNavigationRequest() || inner) return route.continue();
        // The browser follows redirects without asking here, so page loads take one hop at a time.
        const res = await route.fetch({ maxRedirects: 0 }).catch(() => null);
        if (!res) return route.abort();
        const to = res.status() >= 300 && res.status() < 400 && res.headers().location;
        if (!to) return route.fulfill({ response: res });
        const next = new URL(to, r.url());
        if (next.origin === origin) return route.fulfill({ contentType: "text/html", body: `<script>location.replace(${JSON.stringify(next.href).replace(/</g, "\\u003c")})</script>` });
        stopped.add(r);
        blocked.add(`leaving to ${next.host}`);
        return route.abort();
      }
      stopped.add(r);
      blocked.add(`${leaves ? "leaving to" : r.method()} ${leaves ? new URL(r.url()).host : new URL(r.url()).pathname}`);
      return route.abort();
    });
    // A redirect skips the route above, so every finished request is checked as well.
    context.on("requestfinished", (r) => { if (!stopped.has(r) && !requestAllowed(r.method(), r.url(), rules)) escaped.add(`${r.method()} ${new URL(r.url()).pathname}`); });
    // Socket messages pass no route and a worker can open its own, so none of them may start.
    await context.routeWebSocket(/.*/, (ws) => { blocked.add(`WebSocket ${new URL(ws.url()).pathname}`); ws.close(); });
    // A closed shadow root would hide its text from the privacy check, so every one is made open.
    await context.addInitScript(() => { const attach = Element.prototype.attachShadow; Element.prototype.attachShadow = function (o) { return attach.call(this, { ...o, mode: "open" }); }; });
    await context.exposeFunction("stepManualBlocked", (n) => { if (n === "Worker" || n === "SharedWorker") blocked.add(n); });
    await context.addInitScript(() => { for (const n of ["Worker", "SharedWorker"]) Object.defineProperty(window, n, { value: function () { window.stepManualBlocked?.(n); throw new DOMException("blocked", "SecurityError"); } }); });
    const onHost = () => { if (new URL(page.url()).origin !== origin) throw new Error(`left the confirmed host (now ${new URL(page.url()).host}): for a sign-in page run "capture.mjs login ${p.system}"`); };
    context.setDefaultTimeout(15000);
    const page = await context.newPage();
    page.on("requestfailed", (r) => { if (!stopped.has(r) && !/ERR_ABORTED/.test(r.failure()?.errorText ?? "")) blocked.add(`not loaded ${new URL(r.url()).host} ${r.failure()?.errorText ?? ""}`.trim()); });
    let status = 0;
    page.on("response", (r) => { if (r.request().isNavigationRequest() && r.frame() === page.mainFrame()) status = r.status(); });
    const res = await page.goto(pageUrl(system, p.capture.path), { waitUntil: "load" });
    if (res && !res.ok()) throw new Error(`the page answered ${res.status()}`);
    onHost();
    for (const action of p.capture.actions ?? []) {
      const [[kind, value]] = Object.entries(action);
      if (!ACTIONS[kind]) throw new Error(`unknown action "${kind}" (known: ${Object.keys(ACTIONS).join(", ")})`);
      await ACTIONS[kind](page, value);
      onHost();
    }
    await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {});
    onHost();
    if (status >= 400) throw new Error(`the page answered ${status}`);
    await page.evaluate(() => { document.activeElement?.blur?.(); return document.fonts.ready; });
    const view = page.viewportSize();
    const boxOf = async (selector) => {
      const l = page.locator(selector);
      await l.first().waitFor().catch(() => {});
      if (await l.count() !== 1) throw new Error(`"${selector}" matches ${await l.count()} elements, want exactly 1`);
      const b = await l.boundingBox();
      if (!b) throw new Error(`"${selector}" is not visible`);
      if (b.x < 0 || b.y < 0 || b.x + b.width > view.width + 1 || b.y + b.height > view.height + 1) throw new Error(`"${selector}" is outside the screen: scroll to it or use a bigger viewport`);
      return b;
    };
    if (p.capture.scrollTo) await page.locator(p.capture.scrollTo).scrollIntoViewIfNeeded();
    const real = [];
    const swapped = [];
    for (const r of p.replace ?? []) {
      const all = await page.locator(r.selector).elementHandles();
      if (!all.length) throw new Error(`replace "${r.selector}" matches nothing`);
      for (const e of all) {
        // Text inside a shadow root is not seen by the list below, so the plan must name the inner element.
        if (await e.evaluate((el) => [el, ...el.querySelectorAll("*")].some((x) => x.shadowRoot))) throw new Error(`replace "${r.selector}" holds a shadow root: select the text inside it`);
        real.push(...await e.evaluate((el, t) => {
          // Each piece of text is kept on its own, because one piece may show again elsewhere.
          const field = el.tagName === "INPUT" || el.tagName === "TEXTAREA";
          const old = [];
          if (el.tagName === "SELECT") old.push(...[...el.options].filter((o) => o.value || o.selected || el.multiple || el.size > 1).map((o) => o.label));
          else {
            old.push(el.innerText, field ? el.value : null, el.tagName === "OPTION" ? el.label : null);
            const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
            while (walker.nextNode()) old.push(walker.currentNode.data);
          }
          if (el.tagName === "OPTION") el.removeAttribute("label");
          if (el.tagName === "SELECT") { el.replaceChildren(new Option(t, t, true, true)); } else if (field) el.value = t; else el.textContent = t;
          return old.filter((v) => typeof v === "string" && v.trim().length > 1);
        }, r.text).then((vs) => vs.map((v) => ({ v: v.trim(), from: r.selector }))));
        swapped.push({ e, text: r.text });
      }
    }
    const fakes = new Set((p.replace ?? []).map((r) => r.text));
    const guarded = real.filter(({ v }) => !fakes.has(v));
    const values = guarded.map(({ v }) => v);
    // A fake text that holds a real piece could hide a leak, so it is refused instead of ignored.
    if ([...fakes].some((f) => leftovers(f, values).length)) throw new Error("a fake text still holds part of the real text: select only the private part");
    const checkReal = async () => {
      if (!swapped.length) return;
      for (const { e, text } of swapped) {
        const now = await e.evaluate((el) => (el.isConnected ? (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" ? el.value : el.textContent) : null)).catch(() => null);
        if (now !== text) throw new Error("a replaced text changed back: picture not saved");
      }
      for (const frame of page.frames()) {
        const text = await frame.evaluate(() => {
          const out = [];
          const walk = (root) => {
            out.push(root.body?.innerText ?? root.textContent ?? "");
            for (const el of root.querySelectorAll("*")) {
              if (el.matches("input,textarea,select")) out.push(el.value, el.placeholder ?? "", el.selectedOptions?.[0]?.label ?? "");
              if (el.shadowRoot) walk(el.shadowRoot);
            }
          };
          walk(document);
          return out.join("\n");
        });
        const left = leftovers(text, values);
        const from = [...new Set(guarded.filter(({ v }) => left.includes(v)).map((x) => x.from))];
        if (left.length) throw new Error(`text from replace ${from.map((s) => `"${s}"`).join(", ")} still shows on the page: picture not saved. Replace the other place too, or select only the private part`);
      }
    };
    const read = async () => {
      const marks = [];
      for (const m of p.marks ?? []) marks.push({ n: m.n, box: await boxOf(m.selector) });
      const hide = [];
      for (const s of p.hide ?? []) {
        const all = await page.locator(s).all();
        if (!all.length) throw new Error(`hide "${s}" matches nothing, so the private text may still show`);
        for (const l of all) {
          // Every drawn piece is covered, because display: contents and wrapped text have no single box.
          const bs = await l.evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); return [e.getBoundingClientRect(), ...r.getClientRects()].filter((b) => b.width && b.height).map((b) => ({ x: b.x, y: b.y, width: b.width, height: b.height })); });
          if (!bs.length) throw new Error(`hide "${s}": a match has no size, so it cannot be covered. Use a narrower selector`);
          hide.push(...bs.filter((b) => b.x < view.width && b.y < view.height && b.x + b.width > 0 && b.y + b.height > 0));
        }
      }
      return { marks, hide };
    };
    // A picture whose boxes moved while it was taken points at the wrong thing.
    let before, png, same = false;
    for (let t = 0; t < 5 && !same; t++) {
      await checkReal();
      before = await read();
      png = await page.screenshot({ animations: "disabled" });
      same = JSON.stringify(before) === JSON.stringify(await read());
      await checkReal();
    }
    if (!same) throw new Error("the page keeps moving: add a wait action");
    if (escaped.size) throw new Error(`a request that changes data got out: ${[...escaped].join(", ")}`);
    onHost();
    const size = { width: view.width * SCALE, height: view.height * SCALE };
    const px = (b) => ({ x: b.x * SCALE, y: b.y * SCALE, width: b.width * SCALE, height: b.height * SCALE });
    mkdirSync("raw", { recursive: true });
    // Covered before the first save, so no file ever holds the private text.
    await sharp(png).composite([{ input: Buffer.from(coverSvg(before.hide.map(px), size)) }]).png().toFile(path.join("raw", `${label}.png`));
    found[label] = { key: panelKey(p, system), marks: before.marks.map(({ n, box: b }) => ({ n, box: [Math.max(0, b.x / view.width), Math.max(0, b.y / view.height), Math.min(1, b.width / view.width), Math.min(1, b.height / view.height)] })) };
    console.log(`OK    ${label}${blocked.size ? `  (blocked: ${[...blocked].join(", ")})` : ""}`);
  } catch (e) {
    failed++;
    delete found[label];
    rmSync(path.join("raw", `${label}.png`), { force: true });
    console.error(`FAIL  ${label}: ${String(e.message).split("\n")[0]}${blocked.size ? `  (blocked: ${[...blocked].join(", ")})` : ""}`);
  } finally {
    await context.close();
    mkdirSync("raw", { recursive: true });
    writeFileSync(marksFile, `${JSON.stringify(found, null, 2)}\n`);
  }
}
await browser.close();
process.exit(failed ? 1 : 0);
