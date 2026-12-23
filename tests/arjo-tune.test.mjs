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
  const key = "ARJO-TUNE-226A-L77R"; /* issued-format fixture; no generator ships */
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

test("time format never shows 60 seconds", () => {
  assert.equal(Core.formatTime(59.999), "1:00.00");
  assert.equal(Core.formatTime(119.999), "2:00.00");
  assert.equal(Core.formatTime(3599.999), "60:00.00");
  assert.equal(Core.formatTime(0.004), "0:00.00");
  assert.equal(Core.formatTime(0.005), "0:00.01");
});
test("ringtone cap applies after speed", () => {
  const slow = Core.renderChannels(sine(40), SR,
    { start: 0, end: 40, ringtoneCap: true, speed: 0.25, normalize: false, fadeIn: 0, fadeOut: 0 }, 40);
  assert.equal(slow.channels[0].length, 30 * SR);
  const fast = Core.renderChannels(sine(60), SR,
    { start: 0, end: 60, ringtoneCap: true, speed: 2, normalize: false, fadeIn: 0, fadeOut: 0 }, 60);
  assert.equal(fast.channels[0].length, 30 * SR);
});
test("overlapping fades scale instead of crushing", () => {
  const ch = [new Float32Array(SR).fill(1)];
  Core.applyFades(ch, SR, 5, 5);
  assert.ok(ch[0][SR / 2] > 0.45, "center " + ch[0][SR / 2]);
  assert.ok(ch[0][0] < 0.02 && ch[0][SR - 1] < 0.02);
});
test("normalize boost capped, normalize+gain does not hard-clip", () => {
  const quiet = [new Float32Array([0.0002, -0.0002])];
  Core.applyGainNormalize(quiet, 0, true);
  assert.ok(Core.peakOf(quiet) < 0.01);
  const hot = [new Float32Array([0.5, -0.5])];
  Core.applyGainNormalize(hot, 24, true);
  assert.ok(Core.peakOf(hot) <= 0.991 && Core.peakOf(hot) > 0.9);
});
test("non-finite samples become silence, never full-scale", () => {
  const ch = [new Float32Array([NaN, Infinity, -Infinity, 0.5])];
  Core.applyGainNormalize(ch, 0, false);
  assert.deepEqual([...ch[0]], [0, 0, 0, 0.5]);
  const bytes = new Int16Array(Core.encodeWav([new Float32Array([NaN, Infinity])], SR).slice(44));
  assert.deepEqual([...bytes], [0, 0]);
  assert.equal(Core.speedChannels([new Float32Array(0)], 0.25)[0].length, 0);
});
test("overlap-add convolution matches naive convolution", () => {
  let seed = 12345;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 * 2 - 1; };
  const sig = Float32Array.from({ length: 70000 }, rnd);
  const ir = Float32Array.from({ length: 5000 }, () => rnd() * 0.01);
  const wet = Core.convolve(sig, ir);
  for (const i of [0, 100, 32767, 32768, 40000, 69999]) {
    let expect = 0;
    for (let j = 0; j < ir.length && j <= i; j++) expect += sig[i - j] * ir[j];
    assert.ok(Math.abs(wet[i] - expect) < 1e-6, i + ": " + wet[i] + " vs " + expect);
  }
});
test("uncapped render over 10 minutes is refused clearly", () => {
  assert.throws(() => Core.renderChannels(sine(601), SR,
    { start: 0, end: 601, ringtoneCap: false, normalize: false }, 601), RangeError);
});
test("oversized slow render is refused before allocating the output", () => {
  /* 30 min at 0.25x would render 2 hours; refusal must be near-instant,
     proving no multi-gigabyte speed-shift happened first. */
  const ch = [new Float32Array(1800 * 1000).fill(0.1)];
  const t0 = Date.now();
  assert.throws(() => Core.renderChannels(ch, 1000,
    { start: 0, end: 1800, speed: 0.25, ringtoneCap: false }, 1800), RangeError);
  assert.ok(Date.now() - t0 < 100, "refusal took " + (Date.now() - t0) + "ms");
  /* With the cap on, the same input renders exactly 30 s. */
  const capped = Core.renderChannels(ch, 1000,
    { start: 0, end: 1800, speed: 0.25, ringtoneCap: true, normalize: false }, 1800);
  assert.equal(capped.channels[0].length, 30000);
});
test("ringtone cap with reverse keeps the end of the selection", () => {
  const sr = 1000, ch = new Float32Array(100 * sr);
  for (let i = 0; i < ch.length; i++) ch[i] = i / ch.length; /* rising ramp */
  const out = Core.renderChannels([ch], sr,
    { start: 0, end: 100, reverse: true, ringtoneCap: true, normalize: false,
      fadeIn: 0, fadeOut: 0 }, 100);
  assert.equal(out.channels[0].length, 30000);
  assert.ok(out.channels[0][0] > 0.99, "reversed cap starts at selection end");
  assert.ok(out.channels[0][29999] > 0.69 && out.channels[0][29999] < 0.71);
});
test("render rejects unusable audio clearly", () => {
  assert.throws(() => Core.renderChannels([], SR, {}, 1), RangeError);
  assert.throws(() => Core.renderChannels([new Float32Array(0)], SR, {}, 1), RangeError);
  assert.throws(() => Core.renderChannels(sine(1), 0, {}, 1), RangeError);
  assert.throws(() => Core.renderChannels(sine(1), NaN, {}, 1), RangeError);
});
test("export refuses an empty clip instead of writing a header-only WAV", () => {
  assert.throws(() => Core.encodeWav([new Float32Array(0)], SR), RangeError);
  assert.throws(() => Core.encodeWav([], SR), RangeError);
});
test("windows reserved filenames are made saveable", () => {
  for (const n of ["CON", "prn", "Aux", "NUL", "COM1", "lpt9"]) {
    assert.ok(Core.safeFilename(n).startsWith("arjo-"), n);
  }
  assert.equal(Core.safeFilename("Console"), "Console.wav");
});
test("demo tone sample rate is clamped", () => {
  assert.equal(Core.demoTone(10 ** 9).sampleRate, 96000);
  assert.equal(Core.demoTone(1).sampleRate, 8000);
});
test("service worker installs even when binary icons are missing", async () => {
  const vm = await import("node:vm");
  const handlers = {};
  let skipped = false;
  const cache = {
    add: async (asset) => { if (/\.(png|ico)$/.test(asset)) throw new Error("404 " + asset); },
    put: async () => {}
  };
  const self = {
    location: { origin: "https://example.test" },
    addEventListener: (name, fn) => { handlers[name] = fn; },
    skipWaiting: async () => { skipped = true; },
    clients: { claim: async () => {} }
  };
  const sandbox = { self, caches: {
      open: async () => cache, keys: async () => [], delete: async () => true,
      match: async () => undefined },
    fetch: async () => { throw new Error("offline"); }, URL, Response, Promise, console };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, "sw.js"), "utf8"), sandbox);
  let installDone;
  handlers.install({ waitUntil: (p) => { installDone = p; } });
  await installDone; /* must resolve despite every icon 404ing */
  assert.equal(skipped, true);
  /* Offline fetch of an uncached file answers 503, never rejects. */
  let responsePromise;
  handlers.fetch({ request: { method: "GET", url: "https://example.test/nope.png",
      headers: { has: () => false } },
    respondWith: (p) => { responsePromise = p; } });
  const response = await responsePromise;
  assert.equal(response.status, 503);
});
test("local icons and manifest references are valid files", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.webmanifest"), "utf8"));
  for (const icon of manifest.icons) {
    const bytes = fs.readFileSync(path.join(root, icon.src));
    assert.equal(bytes.subarray(1, 4).toString(), "PNG", icon.src);
    const [w, h] = icon.sizes.split("x").map(Number);
    assert.equal(bytes.readUInt32BE(16), w, icon.src + " width");
    assert.equal(bytes.readUInt32BE(20), h, icon.src + " height");
  }
  for (const f of ["icon.svg", "favicon.ico", "apple-touch-icon.png", "icon-1024.png"]) {
    assert.ok(fs.statSync(path.join(root, f)).size > 0, f);
  }
});
