/* ARJO Tune tests. Copyright (c) A.R.J. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const Core = require("../core.js");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SR = 8000;
const sine = (sec, freq = 440, amp = 0.5) => {
  const ch = new Float32Array(Math.floor(sec * SR));
  for (let i = 0; i < ch.length; i++) ch[i] = Math.sin(2 * Math.PI * freq * i / SR) * amp;
  return [ch, Float32Array.from(ch)];
};

test("trim selects exact region", () => {
  const out = Core.trimChannels(sine(2), SR, 0.5, 1.5);
  assert.equal(out[0].length, SR);
});
test("selection clamp handles hostile values", () => {
  assert.deepEqual(Core.clampSelection(-5, 999, 10), { start: 0, end: 10 });
  const s = Core.clampSelection(9.99, 9.99, 10);
  assert.ok(s.end > s.start && s.end <= 10);
  assert.deepEqual(Core.clampSelection("x", null, 0), { start: 0, end: 0 });
});
test("fades taper ends", () => {
  const ch = [new Float32Array(SR).fill(1)];
  Core.applyFades(ch, SR, 0.1, 0.1);
  assert.ok(ch[0][0] < 0.02 && ch[0][SR - 1] < 0.02 && ch[0][SR / 2] === 1);
});
test("normalize brings peak to 0.95 and gain clamps", () => {
  const ch = sine(0.5, 440, 0.1);
  Core.applyGainNormalize(ch, 0, true);
  assert.ok(Math.abs(Core.peakOf(ch) - 0.95) < 0.01);
  const hot = [new Float32Array([0.9, -0.9])];
  Core.applyGainNormalize(hot, 24, false);
  assert.ok(Core.peakOf(hot) <= 1);
});
test("reverse and speed", () => {
  assert.deepEqual([...Core.reverseChannels([new Float32Array([1, 2, 3])])[0]], [3, 2, 1]);
  assert.equal(Core.speedChannels(sine(2), 2)[0].length, SR);
  assert.equal(Core.speedChannels(sine(1), 0.5)[0].length, SR * 2);
  assert.equal(Core.speedChannels(sine(1), 999)[0].length, Math.floor(SR / 3));
});
test("echo adds delayed energy, zero echo is identity", () => {
  const impulse = [new Float32Array(SR)]; impulse[0][0] = 1;
  const wet = Core.applyEcho(impulse, SR, 0.6, 0.1);
  assert.ok(Math.abs(wet[0][800]) > 0.1);
  const dry = Core.applyEcho(sine(0.2), SR, 0, 0.1);
  assert.ok(Math.abs(Core.peakOf(dry) - 0.5) < 0.01);
});
test("generated reverb adds tail energy and stays bounded", () => {
  const impulse = [new Float32Array(SR)]; impulse[0][0] = 0.9;
  const wet = Core.applyReverb(impulse, SR, 0.8);
  let tail = 0; for (let i = 1000; i < SR; i++) tail += Math.abs(wet[0][i]);
  assert.ok(tail > 0.01 && Core.peakOf(wet) <= 1);
  const ir = Core.makeImpulse(SR, 1, 2.8, 42);
  assert.equal(ir.length, SR);
  assert.ok(Math.abs(ir[0]) >= Math.abs(ir[SR - 1]));
});
test("filters attenuate out-of-band energy", () => {
  const energy = (ch) => ch[0].reduce((a, v) => a + v * v, 0);
  const high = sine(0.5, 3000, 0.5);
  const lp = Core.applyBiquad(high, Core.biquadCoeffs("lowpass", 500, SR));
  assert.ok(energy(lp) < energy(high) * 0.2);
  const low = sine(0.5, 60, 0.5);
  const hp = Core.applyBiquad(low, Core.biquadCoeffs("highpass", 800, SR));
  assert.ok(energy(hp) < energy(low) * 0.2);
  assert.throws(() => Core.biquadCoeffs("nope", 100, SR));
});
test("full render pipeline honors cap, reverse, effects", () => {
  const src = sine(40);
  const { channels } = Core.renderChannels(src, SR,
    { start: 0, end: 40, ringtoneCap: true, normalize: true, echo: 0.3, reverb: 0.3, eqLow: 4 }, 40);
  assert.equal(channels[0].length, 30 * SR);
  assert.ok(Core.peakOf(channels) <= 1 && Core.peakOf(channels) > 0.5);
  const uncapped = Core.renderChannels(sine(2), SR, { start: 0, end: 2, ringtoneCap: false, speed: 2 }, 2);
  assert.equal(uncapped.channels[0].length, SR);
});
test("WAV encode/parse round trip", () => {
  const buf = Core.encodeWav(sine(1), SR);
  const head = Core.parseWavHeader(buf);
  assert.deepEqual(head, { channels: 2, sampleRate: SR, bitsPerSample: 16, dataBytes: SR * 4 });
  assert.equal(buf.byteLength, 44 + SR * 4);
  assert.equal(Core.parseWavHeader(new ArrayBuffer(10)), null);
  assert.equal(Core.parseWavHeader(null), null);
});
test("waveform peaks", () => {
  const peaks = Core.waveformPeaks(sine(1, 440, 0.8), 100);
  assert.equal(peaks.length, 100);
  assert.ok(Math.max(...peaks) > 0.7);
  assert.equal(Core.waveformPeaks([], 10).length, 10);
});
test("settings sanitization against hostile input", () => {
  const s = Core.sanitizeSettings({ start: -1, end: "x", speed: 999, echo: 5, gainDb: NaN,
    normalize: "yes", reverse: 1, eqLow: -999, lowpass: 1 });
  assert.equal(s.start, 0); assert.equal(s.speed, 3); assert.equal(s.echo, 0.9);
  assert.equal(s.normalize, true); // hostile type falls back to product default
  assert.equal(Core.sanitizeSettings({ normalize: false }).normalize, false); assert.equal(s.reverse, false);
  assert.equal(s.eqLow, -15); assert.equal(s.lowpass, 200);
  assert.deepEqual(Core.sanitizeSettings(null).speed, 1);
  assert.deepEqual(Core.sanitizeSettings([1, 2]).speed, 1);
});
test("project sanitization strips control chars and caps list", () => {
  const evil = Core.sanitizeProject({ name: "<img src=x onerror=alert(1)>\u0000", settings: { speed: 99 } });
  assert.ok(evil && !evil.name.includes("\u0000") && evil.settings.speed === 3);
  assert.equal(Core.sanitizeProject({ name: "" }), null);
  assert.equal(Core.sanitizeProject("nope"), null);
  const many = Core.sanitizeProjects(Array.from({ length: 500 }, (_, i) => ({ id: "p" + i, name: "N" + i })));
  assert.ok(many.length <= 60);
  assert.deepEqual(Core.sanitizeProjects({}), []);
});
test("license key checksum", () => {
  const key = Core.makeLicenseKey("TUNE", "2026");
  assert.ok(Core.validateLicenseKey(key));
  assert.ok(Core.validateLicenseKey(key.toLowerCase()));
  assert.equal(Core.validateLicenseKey("ARJO-AAAA-AAAA-AAAA"), false);
  assert.equal(Core.validateLicenseKey("<script>"), false);
  assert.equal(Core.validateLicenseKey(null), false);
});
test("filename and time formatting", () => {
  assert.equal(Core.safeFilename("../../etc/passwd"), "etcpasswd.wav");
  assert.equal(Core.safeFilename("My Song!.mp3"), "My-Song.wav");
  assert.equal(Core.safeFilename(""), "arjo-tune.wav");
  assert.equal(Core.formatTime(65.5), "1:05.50");
  assert.equal(Core.formatTime(-3), "0:00.00");
});
test("demo tone is stereo, bounded, audible", () => {
  const demo = Core.demoTone(44100);
  assert.equal(demo.channels.length, 2);
  assert.equal(demo.duration, 8);
  assert.ok(Core.peakOf(demo.channels) > 0.3 && Core.peakOf(demo.channels) <= 1);
});
test("stress: 60s stereo render with all effects", () => {
  const src = sine(60);
  const t0 = Date.now();
  const { channels } = Core.renderChannels(src, SR, { start: 5, end: 35, ringtoneCap: false,
    echo: 0.5, reverb: 0.5, eqLow: 6, eqMid: -3, eqHigh: 6, lowpass: 9000, highpass: 80,
    fadeIn: 1, fadeOut: 1, normalize: true }, 60);
  assert.equal(channels[0].length, 30 * SR);
  assert.ok(channels[0].every(Number.isFinite));
  assert.ok(Date.now() - t0 < 15000, "render too slow");
});
test("repository hygiene: English brand, license, manifest, CSP", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.ok(html.includes("Content-Security-Policy"));
  assert.ok(!html.includes("FORGE"));
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.webmanifest"), "utf8"));
  assert.equal(manifest.name, "ARJO Tune");
  for (const icon of manifest.icons) assert.ok(fs.existsSync(path.join(root, icon.src)), icon.src);
  const license = fs.readFileSync(path.join(root, "LICENSE"), "utf8");
  assert.ok(license.includes("A.R.J Proprietary License"));
  for (const f of ["icon.svg","icon-192.png","icon-512.png","icon-maskable-512.png","apple-touch-icon.png","favicon.ico","GUIDE.md","README.md","CHANGELOG.md","docs/RESEARCH.md","docs/LESSONS_LEARNED.md","mobile/capacitor.config.json","desktop/main.js"]) {
    assert.ok(fs.existsSync(path.join(root, f)), f);
  }
  const allText = ["index.html","app.js","core.js","guide.js","README.md","GUIDE.md","docs/RESEARCH.md"]
    .map((f) => fs.readFileSync(path.join(root, f), "utf8")).join("\n");
  assert.ok(!/\bMIT\b/.test(allText), "no MIT claim");
  const svg = fs.readFileSync(path.join(root, "icon.svg"), "utf8");
  assert.equal((svg.match(/<g[ >]/g) || []).length, (svg.match(/<\/g>/g) || []).length, "svg groups balanced");
});
