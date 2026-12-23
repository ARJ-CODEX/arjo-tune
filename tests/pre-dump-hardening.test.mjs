/* Pre-dump hardening behavioral tests by A.R.J.
   WAV export false-success matrix: Capacitor Filesystem(base64)+Share
   files:[uri], desktop Save-As cancel/failure honesty, native shell
   without save path, browser fallback, busy guard, lockfiles. */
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
const wav = new Uint8Array([82, 73, 70, 70, 1, 2, 3]);
function browserEnv(win) {
  let clicked = null;
  return { env: { window: win, Blob, URL, setTimeout: () => 0,
    document: { createElement: () => (clicked = { click() { this.clicked = true; }, remove() {} }),
      body: { appendChild() {} } } }, get clicked() { return clicked; } };
}
test("Capacitor: base64 CACHE write + Share files:[uri], never url", async () => {
  let shared, written;
  const win = { Capacitor: { Plugins: {
    Filesystem: { writeFile: async (o) => { written = o; return { uri: "content://c/x.wav" }; },
      deleteFile: async () => {} },
    Share: { share: async (o) => { shared = o; } } } } };
  const r = await Core.saveBinaryFile(browserEnv(win).env, "x.wav", "audio/wav", wav);
  assert.equal(r.ok, true);
  assert.equal(written.directory, "CACHE");
  assert.equal(written.encoding, undefined, "binary is base64, not utf8");
  assert.deepEqual([...Buffer.from(written.data, "base64")], [...wav]);
  assert.deepEqual(shared.files, ["content://c/x.wav"]);
  assert.equal(shared.url, undefined);
  win.Capacitor.Plugins.Share.share = async () => { throw new Error("Share canceled"); };
  const c = await Core.saveBinaryFile(browserEnv(win).env, "x.wav", "audio/wav", wav);
  assert.equal(c.ok, false); assert.equal(c.unconfirmed, true);
});
test("desktop Save-As: saved/canceled/failed are distinct", async () => {
  for (const [v, ok, cancelled] of [[{ status: "saved" }, true, undefined],
      [{ status: "canceled" }, false, true], [{ status: "failed" }, false, undefined]]) {
    const win = { arjoTuneDesktop: { saveExport: async () => v } };
    const r = await Core.saveBinaryFile(browserEnv(win).env, "x.wav", "audio/wav", wav);
    assert.equal(r.ok, ok); assert.equal(r.cancelled, cancelled);
  }
  const win = { arjoTuneDesktop: { saveExport: async () => { throw new Error("x"); } } };
  assert.equal((await Core.saveBinaryFile(browserEnv(win).env, "x.wav", "audio/wav", wav)).ok, false);
});
test("native shell without save plugins fails honestly; browser downloads", async () => {
  const b = browserEnv({ Capacitor: { Plugins: {} } });
  assert.deepEqual(await Core.saveBinaryFile(b.env, "x.wav", "audio/wav", wav),
    { ok: false, reason: "no-native-save" });
  assert.equal(b.clicked, null);
  const b2 = browserEnv({});
  assert.equal((await Core.saveBinaryFile(b2.env, "x.wav", "audio/wav", wav)).ok, true);
  assert.equal(b2.clicked.clicked, true);
});
test("mobile declares Filesystem+Share; desktop validates Save-As IPC", () => {
  const mobile = JSON.parse(read("mobile/package.json"));
  assert.ok(mobile.dependencies["@capacitor/filesystem"]);
  assert.ok(mobile.dependencies["@capacitor/share"]);
  const main = read("desktop/main.js");
  assert.ok(main.includes("showSaveDialog") && main.includes('"canceled"'));
  assert.ok(read("desktop/preload.js").includes("saveExport"));
  assert.ok(read("app.js").includes("Core.saveBinaryFile"));
});
test("lockfile + .gitignore present and version-matched", () => {
  const lock = JSON.parse(read("package-lock.json"));
  const pkg = JSON.parse(read("package.json"));
  assert.equal(lock.version, pkg.version);
  const gi = read(".gitignore");
  for (const pat of ["node_modules/", "mobile/www/", ".env", "*.keystore"])
    assert.ok(gi.includes(pat), pat);
});
