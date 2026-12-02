#!/usr/bin/env node
// Quick check of the pure rules: node selftest.mjs. Needs Node only.
import assert from "node:assert/strict";
import { fit, hostProblem, isPrivate, leftovers, mergeMcp, overlaySvg, pageUrl, panelKey, placeBadges, planProblems, playwrightMcp, requestAllowed, writeRules } from "./lib.mjs";

const plan = () => ({ title: "T", flows: [{ title: "F", slides: [{ id: "s", panels: [
  { system: "a", capture: { path: "/" }, marks: [{ n: 1, selector: "#x" }] }, { shot: "raw/b.png", marks: [{ n: 2, box: [0, 0, 1, 1] }] }], steps: [{ n: 1, text: "a" }, { n: 2, text: "b" }] }] }] });
const cfg = () => ({ testData: "none", systems: { a: { kind: "test", base: "http://localhost:1" } } });
assert.deepEqual(planProblems(plan(), cfg()), []);
const broken = (edit) => { const p = plan(), c = cfg(); edit(p.flows[0].slides[0], c); return planProblems(p, c).join("\n"); };
assert.match(broken((s) => s.steps.pop()), /mark 2 has no step text/);
assert.match(broken((s) => s.panels.pop()), /step 2 has no mark/);
assert.match(broken((s) => { s.panels[1].marks[0].n = 1; }), /used twice/);
assert.match(broken((s) => { s.panels[1].marks[0].box = [0.5, 0, 0.6, 1]; }), /inside the image/);
assert.match(broken((s) => { s.panels[0].marks = Array.from({ length: 6 }, (_, i) => ({ n: i + 1, selector: "x" })); }), /more than 5/);
assert.match(broken((s) => { s.id = "../x"; }), /lowercase/);
assert.match(broken((s, c) => { delete c.systems.a.base; }), /no base/);
assert.match(broken((s, c) => { c.testData = "later"; }), /testData/);
assert.match(broken((s, c) => { c.systems.a.kind = "public"; c.systems.a.writes = ["POST ^/x$"]; }), /only a test system/);
assert.match(broken((s, c) => { c.links = [{ from: "a", to: "zz", what: "x" }]; }), /"zz"/);
assert.match(broken((s) => { s.panels[1].replace = [{ selector: "a", text: "b" }]; }), /only with capture/);

const sys = { base: "https://dev.example.test", writes: ["POST ^/api/push$"] };
assert.match(hostProblem("a", sys), /TEST system/);
assert.equal(hostProblem("a", { ...sys, confirmedTestHost: "dev.example.test" }), null);
assert.match(hostProblem("a", { ...sys, base: "https://example.test", confirmedTestHost: "dev.example.test" }), /TEST system/);
const rules = writeRules(sys);
assert.equal(requestAllowed("GET", "https://any.test/x", rules), true);
assert.equal(requestAllowed("POST", "https://dev.example.test/api/push", rules), true);
assert.equal(requestAllowed("POST", "https://other.test/api/push", rules), false);
assert.equal(requestAllowed("DELETE", "https://dev.example.test/api/push", rules), false);
assert.throws(() => writeRules({ ...sys, writes: ["all"] }));

const img = { width: 1000, height: 600 }, same = [1, 2, 3].map((n) => ({ n, box: { x: 0, y: 0, width: 50, height: 20 } }));
const spots = placeBadges(same, img, 16);
for (const a of spots) for (const b of spots) if (a !== b) assert.ok(Math.hypot(a.cx - b.cx, a.cy - b.cy) >= 32);
assert.equal(overlaySvg(same, img).match(/<circle/g).length, 3);
assert.deepEqual(fit({ width: 200, height: 100 }, { x: 0, y: 0, w: 4, h: 4 }), { x: 0, y: 1, w: 4, h: 2 });
assert.deepEqual(mergeMcp({ k: 1, mcpServers: { o: {} } }, "playwright", { c: 1 }).config, { k: 1, mcpServers: { o: {}, playwright: { c: 1 } } });
assert.equal(mergeMcp({ mcpServers: { playwright: {} } }, "playwright", {}).changed, false);
const pw = (b) => playwrightMcp("linux", b);
assert.deepEqual(mergeMcp({ mcpServers: { playwright: pw("chromium") } }, "playwright", pw("msedge")).config.mcpServers.playwright, pw("msedge"));
const own = { mcpServers: { playwright: { ...pw("chromium"), args: [...pw("chromium").args, "--headless"] } } };
assert.equal(mergeMcp(own, "playwright", pw("msedge")).changed, false);
assert.deepEqual(leftovers("សុខដារ៉ា", ["សុខ\u200bដារ៉ា"]), ["សុខ\u200bដារ៉ា"]);
assert.deepEqual(leftovers("Real\u200bPerson", ["Real Person"]), ["Real Person"]);
assert.deepEqual(leftovers("SokDara", ["Sok"]), ["Sok"]);
assert.deepEqual(["10.1.2.3", "172.20.0.1", "::1", "fd00::1", "::ffff:192.168.0.2", "172.32.0.1", "8.8.8.8", "2001:db8::1"].map(isPrivate), [true, true, true, true, true, false, false, false]);
assert.deepEqual(leftovers("Major, 100 items", ["10"]), []);
assert.deepEqual(leftovers("Hi Jo, 김철수님", ["Jo", "김철수"]), ["Jo", "김철수"]);
assert.deepEqual(leftovers("Sok\nDara", ["SokDara"]), ["SokDara"]);
assert.equal(playwrightMcp("win32", "msedge").command, "cmd");
assert.match(hostProblem("g", { kind: "public", base: "https://a.test", confirmedTestHost: "a.test" }), /public site/);
assert.match(hostProblem("g", { base: "file:///etc/passwd" }), /not a web address/);
assert.throws(() => pageUrl(sys, "//evil.test/"), /leaves/);
assert.throws(() => pageUrl(sys, "https://evil.test/"), /leaves/);
assert.equal(pageUrl(sys, "/a"), "https://dev.example.test/a");
assert.deepEqual(leftovers("Hello  SOK Dara", ["sok dara", "x"]), ["sok dara"]);
assert.notEqual(panelKey({ hide: ["a"] }), panelKey({ hide: ["b"] }));
console.log("selftest: ok");
