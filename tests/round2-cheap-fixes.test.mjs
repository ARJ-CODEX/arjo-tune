/* Round-2 cheap-fix regressions by A.R.J: [hidden] CSS, slider
   input/change render split, native bridge base64 ceiling, non-WAV
   import ceiling, changelog entry. Real device NOT TESTED here. */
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
const MB = 1024 * 1024;
function env(win) {
  return { window: win, Blob, URL, setTimeout: () => 0,
    document: { createElement: () => ({ click() {}, remove() {} }),
      body: { appendChild() {} } } };
}

test("F1 global [hidden] rule beats inline-flex buttons", () => {
  assert.match(read("style.css"), /\[hidden\]\{display:none!important\}/);
  /* Undo delete / confirm / wave-empty all toggle the hidden attribute. */
  const html = read("index.html");
  for (const id of ["undoDelete", "confirmBackdrop", "fileInput"])
    assert.ok(html.includes(`id="${id}"`) && html.includes("hidden"), id);
});

test("F2 slider input defers render, change renders, playback restarts once", () => {
  const app = read("app.js");
  assert.ok(app.includes(
    '$(id).addEventListener("input", () => readControls(true, true))'),
    "slider input is label/wave only");
  assert.ok(app.includes(
    '$(id).addEventListener("change", () => { readControls(true, true); render(); })'),
    "slider change renders with the final value");
  assert.ok(app.includes(
    'for (const id of checks) $(id).addEventListener("input", () => readControls(true))'),
    "checkboxes keep immediate render");
  /* Deferred state: pending with no timer, so flush paths render first
     and never play/export/save the stale render. */
  assert.ok(app.includes("clearTimeout(state.renderTimer);\n      state.renderPending = true;"));
  assert.ok(app.includes("function flushRender()"));
  assert.ok(app.indexOf("flushRender();", app.indexOf("async function startPlayback")) <
    app.indexOf("const token = ++state.playToken"), "play flushes before starting");
  assert.ok(app.includes("flushRender();\n    if (!state.source || state.renderError)"),
    "export flushes");
  /* Playback behavior on the change-render is the pre-existing one:
     stop, re-render, restart only if it was playing. */
  assert.ok(app.includes("const wasPlaying = state.playing;"));
  assert.ok(app.includes("if (wasPlaying) startPlayback()"));
});

test("F3 native bridge refuses >~70 MB base64 before encoding, honestly", async () => {
  assert.equal(Core.MAX_NATIVE_BASE64_CHARS, 70 * MB);
  const maxBytes = (70 * MB / 4) * 3; /* 55,050,240 bytes -> exactly 70 MB base64 */
  assert.equal(Core.nativeBase64TooLarge(maxBytes), false);
  assert.equal(Core.nativeBase64TooLarge(maxBytes + 1), true);
  let called = false;
  const win = { ArjNativeSave: { saveBase64: () => { called = true; } } };
  /* Length-only stand-in: the guard must fire on length, before any
     base64 string is built or the bridge is touched. */
  const r = await Core.saveBinaryFile(env(win), "x.wav", "audio/wav",
    { length: maxBytes + 1 });
  assert.deepEqual(r, { ok: false, tooLarge: true, reason: "too-large" });
  assert.equal(called, false, "bridge never called for oversize");
  assert.equal(win.__arjBinarySaved, undefined, "no callback left armed");
  /* A shell-side too-large verdict maps to the same honest result. */
  const win2 = { ArjNativeSave: { saveBase64: () =>
    win2.__arjBinarySaved(false, false, "too-large") } };
  assert.deepEqual(
    await Core.saveBinaryFile(env(win2), "x.wav", "audio/wav", new Uint8Array([1, 2, 3])),
    { ok: false, tooLarge: true, reason: "too-large" });
  assert.equal(win2.__arjBinarySaved, null, "callback cleared");
  /* Busy guard is not wedged by the refusal: a normal save still works. */
  const win3 = { ArjNativeSave: { saveBase64: () => win3.__arjBinarySaved(true, false) } };
  assert.equal((await Core.saveBinaryFile(env(win3), "x.wav", "audio/wav",
    new Uint8Array([1]))).ok, true);
  const app = read("app.js");
  assert.ok(app.includes("too large for the Android save dialog (about 52 MB maximum)"));
  assert.ok(app.includes("nothing was saved"));
});

test("F3 Java shell enforces the identical base64 ceiling as too-large", () => {
  const driver = read("mobile/android-shell/build-arjo-tune-final.py");
  assert.ok(driver.includes("base64.length() > 73400320"), "70 MB in chars");
  assert.equal(73400320, 70 * MB);
  assert.ok(driver.includes('notifyBinarySaved(false, false, "too-large")'));
  assert.ok(!driver.includes("279620268"), "old 200 MB ceiling gone");
});

test("F4 non-WAV import over 40 MB refused, WAV keeps 120 MB", () => {
  assert.equal(Core.MAX_COMPRESSED_IMPORT_BYTES, 40 * MB);
  assert.equal(Core.MAX_WAV_IMPORT_BYTES, 120 * MB);
  assert.equal(Core.importSizeRefusal(40 * MB, false), null, "at cap: allowed");
  assert.match(Core.importSizeRefusal(40 * MB + 1, false), /larger than 40 MB/);
  assert.equal(Core.importSizeRefusal(100 * MB, true), null, "WAV under 120 MB");
  assert.match(Core.importSizeRefusal(120 * MB + 1, true), /larger than 120 MB/);
  assert.match(Core.importSizeRefusal(120 * MB + 1, false), /larger than 120 MB/);
  const riff = new Uint8Array([82, 73, 70, 70, 36, 0, 0, 0, 87, 65, 86, 69]);
  assert.equal(Core.isWavBytes(riff), true);
  assert.equal(Core.isWavBytes(riff.buffer), true);
  assert.equal(Core.isWavBytes(new Uint8Array([73, 68, 51, 3, 0, 0, 0, 0, 0, 0, 0, 0])),
    false, "MP3 ID3 is not WAV whatever the name says");
  assert.equal(Core.isWavBytes(new Uint8Array([82, 73, 70])), false);
  assert.equal(Core.isWavBytes(null), false);
  const app = read("app.js");
  assert.ok(app.includes("file.slice(0, 12).arrayBuffer()"), "header sniff");
  assert.ok(app.indexOf("file.slice(0, 12)") < app.indexOf("await file.arrayBuffer()"),
    "sniff precedes whole-file load");
  assert.ok(app.includes("could not be verified as WAV"));
});

test("F11 changelog documents save dialog and fixes under current 1.0.4", () => {
  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.version, "1.0.4", "no version bump in this pass");
  const log = read("CHANGELOG.md");
  const section = log.slice(log.indexOf("## [1.0.4]"), log.indexOf("## 1.0.3"));
  for (const needle of ["system save dialog", "about 52 MB", "Slider drags",
      "over 40 MB", "Hidden controls"])
    assert.ok(section.includes(needle), needle);
});
