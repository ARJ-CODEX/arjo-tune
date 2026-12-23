/* Round-1 review fix regressions by A.R.J: native binary save bridge,
   undo-delete cap, cap-window trim, import memory, export ceiling,
   staging, and the verified medium fixes. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const Core = require(path.join(root, "core.js"));
const read = (n) => fs.readFileSync(path.join(root, n), "utf8");
const wav = new Uint8Array([82, 73, 70, 70, 1, 2, 3, 250]);

function env(win, timers) {
  return { window: win, Blob, URL,
    setTimeout: (fn, ms) => { if (timers) timers.push({ fn, ms }); return timers ? timers.length : 0; },
    document: { createElement: () => ({ click() { this.clicked = true; }, remove() {} }),
      body: { appendChild() {} } } };
}

test("C1 native shell bridge: ok/cancel/fail distinct, callback cleared", async () => {
  for (const [args, ok, cancelled] of [[[true, false], true, undefined],
      [[false, true], false, true], [[false, false], false, undefined]]) {
    let sent;
    const win = { ArjNative: { exitApp() {} },
      ArjNativeSave: { saveBase64: (name, mime, b64) => {
        sent = { name, mime, b64 };
        win.__arjBinarySaved(args[0], args[1]);
      } } };
    const r = await Core.saveBinaryFile(env(win), "x.wav", "audio/wav", wav);
    assert.equal(r.ok, ok); assert.equal(r.cancelled, cancelled);
    assert.equal(sent.name, "x.wav"); assert.equal(sent.mime, "audio/wav");
    assert.deepEqual([...Buffer.from(sent.b64, "base64")], [...wav]);
    assert.equal(win.__arjBinarySaved, null, "callback cleared after use");
  }
});

test("C1 native bridge: busy guard, throw, and timeout never wedge export", async () => {
  const timers = [];
  const win = { ArjNativeSave: { saveBase64: () => {} } }; /* never calls back */
  const first = Core.saveBinaryFile(env(win, timers), "x.wav", "audio/wav", wav);
  const busy = await Core.saveBinaryFile(env(win, timers), "y.wav", "audio/wav", wav);
  assert.equal(busy.busy, true);
  assert.equal(timers.length, 1);
  timers[0].fn(); /* timeout guard fires */
  assert.deepEqual(await first, { ok: false, reason: "failed" });
  assert.equal(win.__arjBinarySaved, null);
  const throwing = { ArjNativeSave: { saveBase64: () => { throw new Error("gone"); } } };
  assert.equal((await Core.saveBinaryFile(env(throwing), "x.wav", "audio/wav", wav)).ok, false);
  /* After a timeout the next export can proceed again. */
  const win2 = { ArjNativeSave: { saveBase64: () => win2.__arjBinarySaved(true, false) } };
  assert.equal((await Core.saveBinaryFile(env(win2), "x.wav", "audio/wav", wav)).ok, true);
});

test("C1 shell driver source carries the binary bridge contract", () => {
  const driver = read("mobile/android-shell/build-arjo-tune-final.py");
  for (const needle of ["ArjNativeSave", "saveBase64", "__arjBinarySaved",
      "ACTION_CREATE_DOCUMENT", "Base64.decode", "notifyBinarySaved(false, true)",
      "new Thread", "req == 43"])
    assert.ok(driver.includes(needle), needle);
});

test("H2 undo-delete checks the 60 cap before merging", () => {
  /* The sanitizer alone would silently evict the oldest live draft. */
  /* freshProjects() returns newest-first; the sanitizer caps in input
     order before sorting, so merging into a full list silently drops
     whichever live draft falls past position 60. */
  const base = Array.from({ length: 60 }, (_, i) =>
    ({ id: "p" + i, name: "N" + i, savedAt: 1000 + (59 - i) }));
  const merged = Core.sanitizeProjects(
    [{ id: "deleted", name: "Back", savedAt: 99999 }, ...base]);
  assert.equal(merged.length, 60);
  assert.ok(merged.some((p) => p.id === "deleted"));
  assert.ok(!merged.some((p) => p.id === "p59"), "a live draft would be evicted");
  const app = read("app.js");
  const capAt = app.indexOf("if (base.length >= 60)");
  const mergeAt = app.indexOf("Core.sanitizeProjects([state.lastDeleted, ...base])");
  assert.ok(capAt > 0 && mergeAt > capAt, "explicit cap check precedes merge");
  assert.ok(app.includes("cannot be restored yet"));
});

test("H3 cap window is sample-identical to trim-then-cap (fwd/reverse/speed)", () => {
  const sr = 1000;
  const src = [Float32Array.from({ length: 120 * sr }, (_, i) => Math.sin(i / 37)),
               Float32Array.from({ length: 120 * sr }, (_, i) => Math.cos(i / 41))];
  for (const settings of [
    { start: 5, end: 115, ringtoneCap: true, reverse: false, speed: 1 },
    { start: 5, end: 115, ringtoneCap: true, reverse: true, speed: 1 },
    { start: 5, end: 115, ringtoneCap: true, reverse: true, speed: 0.5 },
    { start: 5, end: 115, ringtoneCap: true, reverse: false, speed: 2 },
    { start: 0.0004, end: 119.9996, ringtoneCap: true, reverse: true, speed: 0.25 }
  ]) {
    const got = Core.renderChannels(src, sr,
      { ...settings, normalize: false, fadeIn: 0, fadeOut: 0 }, 120);
    /* Reference: the old whole-selection trim, then cap slice, then the
       same reverse/speed/cap steps the pipeline applies afterwards. */
    const sel = Core.clampSelection(settings.start, settings.end, 120);
    let ref = Core.trimChannels(src, sr, sel.start, sel.end);
    const keep = Math.ceil(30 * sr * settings.speed) + 2;
    if (ref[0].length / settings.speed > 30 * sr)
      ref = ref.map((c) => settings.reverse
        ? c.slice(Math.max(0, c.length - keep)) : c.slice(0, keep));
    if (settings.reverse) ref = Core.reverseChannels(ref);
    ref = Core.speedChannels(ref, settings.speed);
    if (ref[0].length > 30 * sr) ref = ref.map((c) => c.slice(0, 30 * sr));
    assert.equal(got.channels[0].length, ref[0].length);
    assert.deepEqual([...got.channels[0]], [...ref[0]]);
    assert.deepEqual([...got.channels[1]], [...ref[1]]);
    assert.deepEqual(got.selection, sel, "reported selection unchanged");
  }
});

test("H4 import: WAV duration estimate, no defensive copies", () => {
  const sr = 8000;
  const buf = Core.encodeWav([new Float32Array(sr * 2), new Float32Array(sr * 2)], sr);
  assert.ok(Math.abs(Core.estimateWavSeconds(buf) - 2) < 0.01);
  const bogus = buf.slice(0);
  new DataView(bogus).setUint32(40, 0xffffff00, true);
  assert.equal(Core.estimateWavSeconds(bogus), null, "data size beyond file");
  assert.equal(Core.estimateWavSeconds(new ArrayBuffer(10)), null);
  const app = read("app.js");
  assert.ok(!app.includes("arrayBuffer.slice(0)"));
  assert.ok(!app.includes("Float32Array.from(decoded.getChannelData"));
  assert.ok(app.includes("Core.estimateWavSeconds(arrayBuffer)"));
});

test("H5 shared 200 MB export ceiling checked before encoding", () => {
  assert.equal(Core.MAX_EXPORT_BYTES, 200 * 1024 * 1024);
  assert.equal(Core.wavExportBytes([new Float32Array(1000), new Float32Array(1000)]), 4044);
  assert.equal(Core.wavExportBytes([new Float32Array(1000)]), 2044);
  assert.ok(Core.wavExportBytes([new Float32Array(60_000_000),
    new Float32Array(60_000_000)]) > Core.MAX_EXPORT_BYTES);
  const app = read("app.js");
  assert.ok(app.indexOf("Core.wavExportBytes(state.rendered) > Core.MAX_EXPORT_BYTES") <
    app.indexOf("Core.encodeWav(state.rendered"), "pre-check precedes encode");
  assert.ok(app.includes("larger than 200 MB"));
  assert.ok(read("desktop/main.js").includes("200 * 1024 * 1024"), "same ceiling on desktop");
});

test("M11 locale and service worker are staged everywhere index loads them", () => {
  const stage = read("mobile/scripts/stage-web.mjs");
  assert.ok(stage.includes('"locale-en.js"') && stage.includes('"sw.js"'));
  assert.ok(read("sw.js").includes('"locale-en.js"'));
  const desktop = JSON.parse(read("desktop/package.json"));
  assert.ok(desktop.build.files.includes("../locale-en.js"));
});

test("M12 no license-key generator ships", () => {
  assert.equal(Core.makeLicenseKey, undefined);
  assert.ok(!read("core.js").includes("makeLicenseKey"));
  assert.ok(Core.validateLicenseKey("ARJO-TUNE-226A-L77R"));
});

test("M6/M7/M10/M15/M16/M17/L1-L2 verified mediums", () => {
  const app = read("app.js");
  assert.ok(!app.includes("exportUrls"), "M10 dead code removed");
  assert.ok(!app.includes("showDiscard"), "L1 dead branch removed");
  assert.ok(!app.includes("arj-guide-backdrop"), "L2 dead branch removed");
  assert.ok(app.includes('capApp.addListener("backButton", () => { window.__arjBack(); })'),
    "M15 single canonical back handler");
  assert.ok(app.includes("plain tap: selection untouched"), "M7 tap keeps selection");
  assert.ok(app.includes("finished loading after the page was hidden"), "M6 visible status");
  assert.ok(!app.includes("if (!e.persisted) return"), "M6 pageshow always clears closed");
  assert.ok(app.includes("that draft was made for"), "M16 source mismatch warning");
  assert.ok(app.includes("state.confirmQueue.push"), "M17 pending action queued");
  assert.ok(app.includes("Focus trap: keep Tab inside"), "M17 focus trap");
});

test("M13/M14 workflows: npm ci, anydpi skipped, release failure not hidden", () => {
  const android = read(".github/workflows/android.yml");
  assert.ok(android.includes("run: npm ci"));
  assert.ok(android.includes("*anydpi*) continue"));
  assert.ok(!android.includes("assembleRelease || true"));
  assert.ok(read(".github/workflows/windows.yml").includes("run: npm ci"));
});
