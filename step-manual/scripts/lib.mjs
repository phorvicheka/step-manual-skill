// Pure logic: no browser, no npm packages, so selftest.mjs runs anywhere Node runs.

export const MAX_MARKS = 5;
export const MARK_COLOR = "#E11D48";
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** "Save" or { km: "...", en: "..." } → one line per language. */
export const lines = (text) => (text == null ? [] : typeof text === "string" ? [text] : Object.values(text));

/** Every problem in a plan, so the writer fixes them in one pass. Empty means valid. */
export function planProblems(plan, config = {}) {
  const out = configProblems(config);
  if (plan.systems) out.push("systems belong in config.json, not in plan.json");
  if (!lines(plan.title).length) out.push("title is missing");
  if (!Array.isArray(plan.flows) || !plan.flows.length) return [...out, "flows is empty"];
  const ids = new Set();
  for (const flow of plan.flows) {
    if (!lines(flow.title).length) out.push("a flow has no title");
    for (const s of flow.slides ?? []) {
      const at = `slide ${s.id}`;
      if (!/^[a-z0-9-]+$/.test(s.id ?? "")) out.push(`${at}: id must be lowercase letters, digits and dashes`);
      if (ids.has(s.id)) out.push(`${at}: id is used twice`);
      ids.add(s.id);
      if (!s.panels?.length || s.panels.length > 2) out.push(`${at}: needs 1 or 2 panels`);
      const marked = [];
      for (const [i, p] of (s.panels ?? []).entries()) {
        const where = `${at} panel ${i + 1}`;
        if (!p.shot && !p.capture) out.push(`${where}: needs "shot" (an image file) or "capture"`);
        if (p.shot && p.capture) out.push(`${where}: has both "shot" and "capture"`);
        if (p.capture && !config.systems?.[p.system]?.base) out.push(`${where}: system "${p.system}" has no base address in config.json`);
        if (!(p.marks?.length <= MAX_MARKS) && p.marks) out.push(`${where}: more than ${MAX_MARKS} marks, split the slide`);
        for (const m of p.marks ?? []) {
          marked.push(m.n);
          if (!Number.isInteger(m.n) || m.n < 1) out.push(`${where}: mark number ${m.n} is not 1, 2, 3...`);
          if (p.capture ? !m.selector : !isBox(m.box)) out.push(`${where} mark ${m.n}: needs ${p.capture ? "a selector" : "box [x, y, w, h], each 0 to 1, inside the image"}`);
        }
        if (p.replace && !p.capture) out.push(`${where}: replace works only with capture; use hide for a picture file`);
        for (const r of p.replace ?? []) if (!r.selector || typeof r.text !== "string" || !r.text) out.push(`${where}: replace needs { "selector", "text" }`);
        for (const h of p.hide ?? []) if (p.capture ? typeof h !== "string" : !isBox(h)) out.push(`${where}: hide needs ${p.capture ? "selectors" : "boxes"}`);
      }
      const steps = (s.steps ?? []).map((x) => x.n);
      if (new Set(marked).size !== marked.length) out.push(`${at}: a mark number is used twice (numbers continue across both panels)`);
      if (new Set(steps).size !== steps.length) out.push(`${at}: a step number is used twice`);
      for (const n of marked) if (!steps.includes(n)) out.push(`${at}: mark ${n} has no step text`);
      for (const n of steps) if (!marked.includes(n)) out.push(`${at}: step ${n} has no mark on a picture`);
      for (const st of s.steps ?? []) if (!lines(st.text).length) out.push(`${at}: step ${st.n} has no text`);
    }
  }
  return out;
}

/** Problems in config.json: the user's answers about their systems. */
export function configProblems(config) {
  const out = [];
  if (!["none", "needed", "ready"].includes(config.testData)) out.push('config.json: testData must be "none", "needed" or "ready"');
  const systems = config.systems ?? {};
  for (const [name, s] of Object.entries(systems)) {
    if (!/^[a-z0-9-]+$/.test(name)) out.push(`config.json: system name "${name}" must be lowercase letters, digits and dashes`);
    if (!["test", "public", "pictures"].includes(s.kind)) out.push(`config.json: system "${name}" kind must be "test", "public" or "pictures"`);
    if (s.kind !== "test" && s.writes?.length) out.push(`config.json: system "${name}" may not have writes, only a test system may`);
    if (s.kind === "pictures" && s.base) out.push(`config.json: system "${name}" is "pictures", so it has no base`);
  }
  for (const l of config.links ?? []) {
    for (const end of [l.from, l.to]) if (!Object.hasOwn(systems, end ?? "")) out.push(`config.json: link names "${end}", which is not a system`);
    if (!lines(l.what).length) out.push(`config.json: link ${l.from} to ${l.to} does not say what is sent`);
  }
  return out;
}

function isBox(b) {
  return Array.isArray(b) && b.length === 4 && b.every((v) => typeof v === "number" && v >= 0 && v <= 1)
    && b[2] > 0 && b[3] > 0 && b[0] + b[2] <= 1.0001 && b[1] + b[3] <= 1.0001;
}

/** Fraction box → pixel box. */
export const toPixels = ([x, y, w, h], img) => ({ x: x * img.width, y: y * img.height, width: w * img.width, height: h * img.height });

/**
 * A system may be opened only after the user confirmed that exact host is a test system.
 * Returns the reason it may not, or null.
 */
export function hostProblem(name, system) {
  let host;
  try { const u = new URL(system.base); if (!/^https?:$/.test(u.protocol)) throw 0; host = u.host; } catch { return `system "${name}": base is not a web address`; }
  if (system.kind === "public") return system.confirmedPublicHost === host ? null : `system "${name}": ask the user if ${host} is a public site that needs no sign-in; if yes, set "confirmedPublicHost": "${host}"`;
  if (system.confirmedTestHost !== host) return `system "${name}": ask the user if ${host} is a TEST system; if yes, set "confirmedTestHost": "${host}"`;
  return null;
}

/** "POST ^/api/push$" rules. A rule applies only to its own system's origin. */
export function writeRules(system) {
  const origin = new URL(system.base).origin;
  return (system.writes ?? []).map((v) => {
    const m = /^([A-Z]+)\s+(\^\S+)$/.exec(v);
    if (!m) throw new Error(`writes "${v}": want "<METHOD> ^<path pattern>"`);
    return { method: m[1], origin, path: new RegExp(m[2]) };
  });
}

/** The one page address a capture may open: always on the confirmed origin. */
export function pageUrl(system, where) {
  const u = new URL(where, system.base);
  if (u.origin !== new URL(system.base).origin) throw new Error(`path "${where}" leaves the confirmed host`);
  return u.href;
}

/**
 * Real values still readable on a page, compared without case, spacing or invisible characters.
 * A short number must stand alone, so "10" is not found in "100". Letters match anywhere, because a missed name is worse than a stopped picture.
 */
export function leftovers(text, values) {
  const seen = (s) => s.normalize("NFKC").toLowerCase().replace(/\p{Cf}+/gu, "");
  const plain = (s) => seen(s).replace(/\s+/g, "");
  const page = plain(text), spaced = seen(text);
  const found = (v) => /^[0-9]{2,3}$/.test(v) ? new RegExp(`(^|[^0-9])${[...v].join("\\s*")}($|[^0-9])`).test(spaced) : v.length > 1 && page.includes(v);
  return [...new Set(values)].filter((v) => found(plain(v)));
}

/** True for an address inside a company or on this computer. */
export function isPrivate(ip) {
  const v4 = ip.replace(/^::ffff:/i, "");
  return /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(v4) || /^(::1$|f[cd][0-9a-f]{2}:|fe[89ab][0-9a-f]:)/i.test(ip);
}

/** What a picture depends on. When this changes, the old picture is out of date. */
export const panelKey = (panel, system) => JSON.stringify([system?.base, system?.viewport, panel.system, panel.capture, panel.marks, panel.hide, panel.replace]);

export const BROWSERS = ["chromium", "msedge", "chrome"];

/** True when the browser may send this request. Anything that can change data needs a rule. */
export function requestAllowed(method, url, rules) {
  if (SAFE_METHODS.has(method.toUpperCase())) return true;
  const u = new URL(url);
  return rules.some((r) => r.method === method.toUpperCase() && r.origin === u.origin && r.path.test(u.pathname));
}

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));
export const badgeRadius = (width) => Math.max(14, Math.round(width * 0.016));

/** Number positions: the outer top-left corner, else the next free spot. Two badges never overlap. */
export function placeBadges(marks, img, r) {
  const taken = [];
  const free = (p) => taken.every((q) => Math.hypot(p.cx - q.cx, p.cy - q.cy) >= 2 * r + 2);
  return marks.map(({ n, box: b }) => {
    const out = Math.round(r * 0.7), step = 2 * r + 2;
    const l = b.x - out, t = b.y - out, rt = b.x + b.width + out, bt = b.y + b.height + out;
    const spots = [[l, t], [rt, t], [l, bt], [rt, bt], ...[1, 2, 3, 4, 5].flatMap((k) => [[l + k * step, t], [l, t + k * step], [l - k * step, t], [l, t - k * step]])]
      .map(([x, y]) => ({ cx: clamp(x, r + 2, img.width - r - 2), cy: clamp(y, r + 2, img.height - r - 2) }));
    const spot = spots.find(free);
    if (!spot) throw new Error(`mark ${n}: no free place for its number, split the slide`);
    taken.push(spot);
    return { n, ...spot };
  });
}

/** Red boxes and numbers. The white edge keeps red visible on any background. */
export function overlaySvg(marks, img) {
  const r = badgeRadius(img.width), sw = Math.max(3, Math.round(r / 5)), g = sw;
  const boxes = marks.map(({ box: b }) => {
    const x = clamp(b.x - g, sw, img.width), y = clamp(b.y - g, sw, img.height);
    const w = clamp(b.x + b.width + g, 0, img.width - sw) - x, h = clamp(b.y + b.height + g, 0, img.height - sw) - y;
    const rect = (c, s) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${sw}" fill="none" stroke="${c}" stroke-width="${s}"/>`;
    return rect("#FFFFFF", sw + 3) + rect(MARK_COLOR, sw);
  });
  const badges = placeBadges(marks, img, r).map((p) =>
    `<circle cx="${p.cx}" cy="${p.cy}" r="${r}" fill="${MARK_COLOR}" stroke="#FFFFFF" stroke-width="${sw}"/>`
    + `<text x="${p.cx}" y="${p.cy}" dy="0.36em" text-anchor="middle" font-family="Arial, DejaVu Sans, sans-serif" font-weight="700" font-size="${Math.round(r * 1.25)}" fill="#FFFFFF">${p.n}</text>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${img.width}" height="${img.height}">${boxes.join("")}${badges.join("")}</svg>`;
}

/** Opaque covers. A blur can be reversed; a solid box cannot. */
export function coverSvg(boxes, img) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${img.width}" height="${img.height}">${boxes.map((b) => `<rect x="${Math.floor(b.x)}" y="${Math.floor(b.y)}" width="${Math.ceil(b.width) + 1}" height="${Math.ceil(b.height) + 1}" fill="#94A3B8"/>`).join("")}</svg>`;
}

/** Largest size that fits the frame, centred. */
export function fit(img, frame) {
  const k = Math.min(frame.w / img.width, frame.h / img.height);
  const w = img.width * k, h = img.height * k;
  return { x: frame.x + (frame.w - w) / 2, y: frame.y + (frame.h - h) / 2, w, h };
}

export const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Add one MCP server to a config, keeping everything already there. */
export function mergeMcp(config, name, entry) {
  const old = config.mcpServers?.[name];
  // Only an entry exactly as setup writes it may follow a changed browser; a person's own flags stay.
  const same = (x, y) => x.command === y.command && JSON.stringify(x.args) === JSON.stringify(y.args);
  const ours = old && ["win32", "linux"].some((pf) => BROWSERS.some((br) => same(old, playwrightMcp(pf, br))));
  if (old && (!ours || Object.keys(old).length > 2 || same(old, entry))) return { config, changed: false };
  return { config: { ...config, mcpServers: { ...config.mcpServers, [name]: entry } }, changed: true };
}

/** Windows starts npx through cmd, because npx there is a .cmd file. */
export function playwrightMcp(platform, browser) {
  const args = ["-y", "@playwright/mcp@latest", "--isolated", ...(browser === "chromium" ? [] : ["--browser", browser])];
  return platform === "win32" ? { command: "cmd", args: ["/c", "npx", ...args] } : { command: "npx", args };
}
