#!/usr/bin/env node
// Draws the marks, then makes out/manual.pdf and manual.docx (every slide) and out/slides.pptx (slides without "deck": false).
// Run inside the work folder: node build.mjs
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { coverSvg, escapeHtml as h, fit, lines, overlaySvg, panelKey, toPixels } from "./lib.mjs";
import { launchOptions, need, readPlan, stop } from "./work.mjs";

// A stopped build must leave no file, old or half made, that looks finished. Only a work folder is cleared.
const clear = () => { if (existsSync("plan.json") && existsSync("config.json")) for (const f of ["manual.html", "manual.pdf", "manual.docx", "slides.pptx"]) rmSync(path.join("out", f), { force: true }); };
try { clear(); } catch (e) { stop(`close the open file and run again: ${e.message}`, 1); }
process.on("exit", (code) => { if (code) try { clear(); } catch { console.error("STOP  close the files in out/ and run again: they are not finished"); } });
const { plan, config } = readPlan();
const sharp = need("sharp"), PptxGenJS = need("pptxgenjs"), { chromium } = need("playwright");
const FONT = plan.font ?? "Leelawadee UI"; // on Windows 10 and 11, and it has Khmer letters
const ACCENT = (plan.accent ?? "#1D4ED8").replace("#", "");
const INK = "0F172A", MUTED = "64748B";
const captured = existsSync("raw/marks.json") ? JSON.parse(readFileSync("raw/marks.json", "utf8")) : {};
rmSync(path.join("out", "images"), { recursive: true, force: true });
mkdirSync(path.join("out", "images"), { recursive: true });

for (const s of plan.flows.flatMap((f) => f.slides ?? [])) {
  for (const [i, p] of s.panels.entries()) {
    const label = `${s.id}-${i + 1}`;
    const src = p.shot ?? path.join("raw", `${label}.png`);
    if (!existsSync(src)) stop(`${label}: no picture at ${src}`);
    const inside = path.relative(realpathSync("."), realpathSync(src));
    if (inside.startsWith("..") || path.isAbsolute(inside)) stop(`${label}: ${src} is outside the work folder, copy it into raw/`);
    if (p.capture && !captured[label]) stop(`${label}: run capture.mjs first, its last run failed`);
    if (p.capture && captured[label].key !== panelKey(p, config.systems[p.system])) stop(`${label}: the plan or config changed after the picture: run capture.mjs --slide ${s.id}`);
    const marks = p.capture ? captured[label].marks : p.marks ?? [];
    const base = await sharp(src).rotate().toBuffer({ resolveWithObject: true });
    const img = { width: base.info.width, height: base.info.height };
    const layers = [];
    if (!p.capture && p.hide?.length) layers.push({ input: Buffer.from(coverSvg(p.hide.map((b) => toPixels(b, img)), img)) });
    if (marks.length) layers.push({ input: Buffer.from(overlaySvg(marks.map((m) => ({ n: m.n, box: toPixels(m.box, img) })), img)) });
    p.file = path.join("out", "images", `${label}.png`);
    const marked = await sharp(base.data).composite(layers).png().toBuffer();
    const done = await sharp(marked).resize({ width: 1800, withoutEnlargement: true }).png().toFile(p.file);
    p.size = { width: done.width, height: done.height };
  }
}
const systemName = (p) => lines(config.systems?.[p.system]?.name ?? p.system);

// --- slides ---
const deck = new PptxGenJS();
deck.layout = "LAYOUT_WIDE"; // 13.33 x 7.5 inches
const text = (slide, content, o) => slide.addText(content, { fontFace: FONT, color: INK, margin: 0, fit: "shrink", ...o });
const heading = (slide, t) => { slide.addShape("rect", { x: 0, y: 0, w: 0.18, h: 7.5, fill: { color: ACCENT }, line: { color: ACCENT } }); text(slide, lines(t).join("  |  "), { x: 0.5, y: 0.25, w: 12.3, h: 0.6, fontSize: 24, bold: true }); };

const cover = deck.addSlide();
cover.background = { color: ACCENT };
text(cover, lines(plan.title).join("\n"), { x: 0.9, y: 2, w: 11.5, h: 2, fontSize: 40, bold: true, color: "FFFFFF", valign: "bottom" });
text(cover, [...lines(plan.subtitle), ...lines(plan.date)].join("\n") || " ", { x: 0.9, y: 4.2, w: 11.5, h: 1.2, fontSize: 18, color: "FFFFFF", valign: "top" });

const L = { contents: "Contents", map: "How the systems connect", problems: "Common problems", contact: "Contact", ...plan.labels };
const join = (t) => lines(t).join("  |  ");
const sys = (n) => join(config.systems[n].name ?? n);
const links = config.links ?? [];
const agenda = deck.addSlide();
heading(agenda, L.contents);
text(agenda, plan.flows.map((f, k) => ({ text: `${k + 1}.  ${join(f.title)}`, options: { breakLine: true } })), { x: 0.5, y: 1.2, w: 12.3, h: 5.8, fontSize: 20, valign: "top", paraSpaceAfter: 8 });
if (links.length) {
  const s = deck.addSlide();
  heading(s, L.map);
  const rowH = Math.min(1.3, 5.6 / links.length);
  links.forEach((l, k) => {
    const y = 1.3 + k * rowH, bh = rowH - 0.25, box = (t, x) => text(s, t, { shape: "roundRect", x, y, w: 3.4, h: bh, fontSize: 16, bold: true, align: "center", valign: "middle", fill: { color: "EFF6FF" }, line: { color: ACCENT, width: 1.5 } });
    box(sys(l.from), 0.5); box(sys(l.to), 9.4);
    s.addShape("rightArrow", { x: 4.1, y: y + bh / 2 - 0.05, w: 5.1, h: 0.3, fill: { color: ACCENT }, line: { color: ACCENT } });
    text(s, join(l.what), { x: 4.1, y, w: 5.1, h: bh / 2 - 0.08, fontSize: 13, align: "center", valign: "bottom" });
  });
}

for (const flow of plan.flows) {
  if (flow.diagram?.length) {
    const s = deck.addSlide();
    heading(s, flow.title);
    const n = flow.diagram.length, perRow = Math.min(n, 4), gap = 0.6, w = (12.3 - gap * (perRow - 1)) / perRow;
    const rows = Math.ceil(n / perRow), bh = Math.min(1.5, (5.6 - (rows - 1) * 0.5) / rows);
    flow.diagram.forEach((d, k) => {
      const x = 0.5 + (k % perRow) * (w + gap), y = 1.5 + Math.floor(k / perRow) * (bh + 0.5);
      text(s, `${k + 1}. ${lines(d).join("\n")}`, { shape: "roundRect", x, y, w, h: bh, fontSize: 16, align: "center", valign: "middle", margin: 6, fill: { color: "EFF6FF" }, line: { color: ACCENT, width: 1.5 } });
      if (k < n - 1 && (k + 1) % perRow) s.addShape("rightArrow", { x: x + w + 0.12, y: y + bh / 2 - 0.15, w: gap - 0.24, h: 0.3, fill: { color: ACCENT }, line: { color: ACCENT } });
    });
  }
  for (const sl of (flow.slides ?? []).filter((x) => x.deck !== false)) {
    const s = deck.addSlide();
    heading(s, sl.title ?? flow.title);
    const two = sl.panels.length === 2, count = (sl.steps ?? []).reduce((a, x) => a + lines(x.text).length, 0);
    const cols = count > 6 ? 2 : 1, perCol = Math.ceil((sl.steps ?? []).length / cols);
    const colSteps = Array.from({ length: cols }, (_, k) => (sl.steps ?? []).slice(k * perCol, (k + 1) * perCol));
    // Counted at 14 point with wide letters, so a long line that wraps has its room.
    const perLine = cols === 2 ? 55 : 115;
    const tall = Math.max(1, ...colSteps.map((c) => c.reduce((a, x) => a + lines(x.text).reduce((n, t) => n + Math.ceil((t.length + 5) / perLine), 0), 0)));
    const stepsH = Math.min(2.4, 0.1 + 0.33 * tall), size = Math.min(14, Math.floor((stepsH * 72) / (tall * 1.3)));
    if (size < 9) stop(`${sl.id}: too many step lines for one slide, split it`);
    const top = 1.3, frameH = 7.2 - top - stepsH - 0.2;
    sl.panels.forEach((p, k) => {
      const frame = { x: two ? 0.5 + k * 6.25 : 0.5, y: top, w: two ? 6.05 : 12.3, h: frameH };
      const name = systemName(p).join(" / ");
      if (name) text(s, name, { x: frame.x, y: 0.93, w: frame.w, h: 0.32, fontSize: 13, bold: true, color: ACCENT, align: two ? "center" : "left" });
      s.addImage({ path: path.resolve(p.file), ...fit(p.size, frame), altText: lines(sl.title ?? flow.title).join(" ") });
    });
    colSteps.forEach((c, k) => {
      const runs = c.flatMap((st) => lines(st.text).map((t, n) => ({ text: `${n ? "     " : `${st.n}.  `}${t}`, options: { color: n ? MUTED : INK, bold: !n, breakLine: true } })));
      if (runs.length) text(s, runs, { x: 0.5 + k * 6.25, y: 7.2 - stepsH, w: cols === 2 ? 6.05 : 12.3, h: stepsH, fontSize: size, valign: "top" });
    });
    if (sl.notes) s.addNotes(lines(sl.notes).join("\n"));
  }
}
if (plan.problems?.length) {
  const s = deck.addSlide();
  heading(s, L.problems);
  text(s, plan.problems.flatMap((x) => [...lines(x.problem).map((t) => ({ text: t, options: { bold: true, breakLine: true } })), ...lines(x.fix).map((t) => ({ text: t, options: { color: MUTED, breakLine: true } }))]), { x: 0.5, y: 1.2, w: 12.3, h: 5.8, fontSize: 14, valign: "top" });
}
await deck.writeFile({ fileName: path.join("out", "slides.pptx") });

// --- full manual ---
const fontDir = path.join("node_modules", "@fontsource", "noto-sans-khmer", "files");
const face = [400, 700].flatMap((w) => [["khmer", "U+1780-17FF,U+19E0-19FF,U+200B-200D,U+25CC"], ["latin", "U+0000-00FF,U+2000-206F"]].map(([sub, range]) => {
  const f = path.join(fontDir, `noto-sans-khmer-${sub}-${w}-normal.woff2`);
  if (!existsSync(f)) stop(`font file missing: ${f}. Run setup.mjs`);
  return `@font-face{font-family:Manual;font-weight:${w};unicode-range:${range};src:url(data:font/woff2;base64,${readFileSync(f).toString("base64")})}`;
})).join("");
const para = (t, tag = "span") => lines(t).map((x, k) => `<${tag} class="l${k ? 2 : 1}">${h(x)}</${tag}>`).join("");
const section = (sl, flow) => `<section><h2>${h(lines(sl.title ?? flow.title).join("  |  "))}</h2>
<div class="panels p${sl.panels.length}">${sl.panels.map((p) => `<figure><figcaption>${h(systemName(p).join(" / "))}</figcaption><img src="data:image/png;base64,${readFileSync(p.file).toString("base64")}"></figure>`).join("")}</div>
<ol>${(sl.steps ?? []).map((st) => `<li><b>${st.n}</b><div>${para(st.text, "p")}</div></li>`).join("")}</ol></section>`;
// One section is one page, so the contents page can print true page numbers.
const pages = [{ html: `<section><h1>${para(plan.title)}</h1>${para(plan.subtitle)}${para(plan.date)}</section>` }, {}];
const add = (title, html) => pages.push({ title, html });
if (links.length) add(L.map, `<section><h2>${h(join(L.map))}</h2>${links.map((l) => `<div class="link"><b>${h(sys(l.from))}</b><i>${h(join(l.what))} &#8594;</i><b>${h(sys(l.to))}</b></div>`).join("")}</section>`);
for (const f of plan.flows) {
  if (f.diagram?.length) add(f.title, `<section><h2>${h(join(f.title))}</h2><div class="flow">${f.diagram.map((d, k) => `<div><b>${k + 1}.</b> ${para(d)}</div>`).join("")}</div></section>`);
  for (const s of f.slides ?? []) add(s.title ?? f.title, section(s, f));
}
if (plan.problems?.length) add(L.problems, `<section><h2>${h(join(L.problems))}</h2>${plan.problems.map((x) => `<div class="prob"><b>${para(x.problem)}</b>${para(x.fix)}</div>`).join("")}${plan.contact ? `<p><b>${h(join(L.contact))}:</b> ${h(join(plan.contact))}</p>` : ""}</section>`);
pages[1].html = `<section><h2>${h(join(L.contents))}</h2><div class="toc">${pages.map((p, k) => (p.title ? `<div><span>${h(join(p.title))}</span><em>${k + 1}</em></div>` : "")).join("")}</div></section>`;
const html = `<!doctype html><meta charset="utf-8"><title>${h(lines(plan.title).join(" "))}</title><style>${face}
@page{size:A4 landscape;margin:12mm}*{box-sizing:border-box}body{font:13px/1.6 Manual,"${h(FONT)}",sans-serif;color:#${INK};margin:0}
section{break-after:page;break-inside:avoid}section:last-child{break-after:auto}h1{font-size:34px;line-height:1.5;margin:55mm 0 6mm;color:#${ACCENT}}h2{font-size:19px;margin:0 0 3mm;padding-left:3mm;border-left:2mm solid #${ACCENT}}
.panels{display:flex;gap:5mm;justify-content:center}figure{margin:0;flex:1;text-align:center}figcaption{font-weight:700;color:#${ACCENT};min-height:1.6em}img{max-width:100%;max-height:112mm;border:1px solid #CBD5E1}
ol{list-style:none;margin:3mm 0 0;padding:0}li{display:flex;gap:3mm;margin-bottom:1.5mm}li .l1{font-weight:700}li b{flex:none;width:6mm;height:6mm;border-radius:50%;background:#E11D48;color:#fff;text-align:center;line-height:6mm}p{margin:0}.l2{color:#${MUTED}}span{display:block}
.toc{columns:${pages.length > 24 ? 2 : 1};column-gap:10mm}.toc div{display:flex;justify-content:space-between;border-bottom:1px dotted #94A3B8;break-inside:avoid}.toc em{font-style:normal}.link{display:flex;align-items:center;justify-content:center;gap:8mm;margin:6mm 0}.link b{border:1.5px solid #${ACCENT};background:#EFF6FF;border-radius:2mm;padding:4mm 10mm}.prob{margin-bottom:4mm}.flow{display:flex;flex-wrap:wrap;gap:4mm;margin-top:8mm}.flow div{border:1.5px solid #${ACCENT};background:#EFF6FF;border-radius:2mm;padding:4mm;width:60mm;text-align:center}</style>
${pages.map((p) => p.html).join("")}`;
writeFileSync(path.join("out", "manual.html"), html);
const browser = await chromium.launch(launchOptions());
const page = await browser.newPage();
await page.setContent(html, { waitUntil: "load" });
await page.evaluate(() => document.fonts.ready);
const pdf = await page.pdf({ path: path.join("out", "manual.pdf"), preferCSSPageSize: true, printBackground: true, displayHeaderFooter: true, headerTemplate: "<span></span>", footerTemplate: '<div style="font-size:8px;width:100%;text-align:center"><span class="pageNumber"></span> / <span class="totalPages"></span></div>' });
await browser.close();
const printed = Math.max(...[...pdf.toString("latin1").matchAll(/\/Type\s*\/Pages[^>]*?\/Count (\d+)|\/Count (\d+)[^>]*?\/Type\s*\/Pages/g)].map((m) => Number(m[1] ?? m[2])), 0);
if (printed !== pages.length) stop(`the PDF has ${printed} pages, want ${pages.length}: one page is too full. Shorten its step text or split the slide`, 1);

// --- Word ---
const X = need("docx");
const run = (t, o = {}) => new X.TextRun({ text: t, font: { ascii: FONT, hAnsi: FONT, cs: FONT, eastAsia: FONT }, ...o });
const par = (t, o = {}, r = {}) => new X.Paragraph({ ...o, children: lines(t).flatMap((x, k) => [...(k ? [run("", { break: 1 })] : []), run(x, r)]) });
const pic = (p, w) => new X.ImageRun({ type: "png", data: readFileSync(p.file), transformation: { width: Math.round(fit(p.size, { x: 0, y: 0, w, h: 400 }).w), height: Math.round(fit(p.size, { x: 0, y: 0, w, h: 400 }).h) }, altText: { name: "step", title: "step", description: systemName(p).join(" ") } });
const none = { style: X.BorderStyle.NONE, size: 0, color: "FFFFFF" };
const head = (t, level) => par(join(t), { heading: level, keepNext: true }, { color: ACCENT, bold: true });
const body = [par(plan.title, { spacing: { before: 3000 } }, { size: 64, bold: true, color: ACCENT }), par(plan.subtitle), par(plan.date),
  new X.Paragraph({ pageBreakBefore: true, children: [run(join(L.contents), { bold: true, size: 32 })] }),
  ...plan.flows.map((f, k) => new X.Paragraph({ children: [new X.InternalHyperlink({ anchor: `flow${k}`, children: [run(`${k + 1}. ${join(f.title)}`)] })] }))];
if (links.length) body.push(head(L.map, X.HeadingLevel.HEADING_1), ...links.map((l) => par(`${sys(l.from)} → ${sys(l.to)}: ${join(l.what)}`)));
plan.flows.forEach((f, k) => {
  body.push(new X.Paragraph({ heading: X.HeadingLevel.HEADING_1, pageBreakBefore: true, children: [new X.Bookmark({ id: `flow${k}`, children: [run(join(f.title), { bold: true, color: ACCENT })] })] }));
  f.diagram?.forEach((d, n) => body.push(par(`${n + 1}. ${join(d)}`)));
  for (const s of f.slides ?? []) {
    body.push(head(s.title ?? f.title, X.HeadingLevel.HEADING_2));
    const w = s.panels.length === 2 ? 440 : 900;
    body.push(new X.Table({ width: { size: 100, type: X.WidthType.PERCENTAGE }, borders: { top: none, bottom: none, left: none, right: none, insideHorizontal: none, insideVertical: none }, rows: [new X.TableRow({ cantSplit: true, children: s.panels.map((p) => new X.TableCell({ children: [par(systemName(p).join(" / "), { alignment: X.AlignmentType.CENTER }, { bold: true }), new X.Paragraph({ alignment: X.AlignmentType.CENTER, children: [pic(p, w)] })] })) })] }));
    for (const st of s.steps ?? []) body.push(new X.Paragraph({ children: [run(`${st.n}.  `, { bold: true, color: "E11D48" }), ...lines(st.text).flatMap((t, n) => [...(n ? [run("", { break: 1 })] : []), run(t, n ? { color: MUTED } : { bold: true })])] }));
  }
});
if (plan.problems?.length) body.push(head(L.problems, X.HeadingLevel.HEADING_1), ...plan.problems.flatMap((x) => [par(x.problem, {}, { bold: true }), par(x.fix)]), ...(plan.contact ? [par(`${join(L.contact)}: ${join(plan.contact)}`)] : []));
const doc = new X.Document({ sections: [{ properties: { page: { size: { orientation: X.PageOrientation.LANDSCAPE, width: 11906, height: 16838 }, margin: { top: 720, bottom: 720, left: 720, right: 720 } } }, children: body }] });
writeFileSync(path.join("out", "manual.docx"), await X.Packer.toBuffer(doc));
const all = plan.flows.flatMap((f) => f.slides ?? []);
console.log(`OK    out/manual.pdf and manual.docx (${all.length} step pages), out/slides.pptx (${all.filter((s) => s.deck !== false).length} step slides)`);
