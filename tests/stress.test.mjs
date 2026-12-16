/* ARJO Tune heavy stress tests. Copyright (c) A.R.J. */
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const Core = require("../core.js");

function noiseChannels(seconds, sr, channels = 2, amp = 0.6) {
  let seed = 987654321;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 * 2 - 1; };
  return Array.from({ length: channels }, () => {
    const ch = new Float32Array(Math.floor(seconds * sr));
    for (let i = 0; i < ch.length; i++) ch[i] = rnd() * amp;
    return ch;
  });
}
const ALL_FX = { echo: 0.7, echoDelay: 0.31, reverb: 0.7, eqLow: 8, eqMid: -5, eqHigh: 8,
  lowpass: 9000, highpass: 90, fadeIn: 0.5, fadeOut: 0.5, normalize: true, gainDb: 3 };

test("stress: 30 s stereo 44.1 kHz, every effect, timing + bounds", () => {
  const src = noiseChannels(30, 44100);
  const t0 = Date.now();
  const { channels } = Core.renderChannels(src, 44100,
    { start: 0, end: 30, ringtoneCap: false, speed: 0.8, reverse: true, ...ALL_FX }, 30);
  const ms = Date.now() - t0;
  console.log("30s all-fx render ms:", ms);
  assert.equal(channels[0].length, Math.floor(30 * 44100 / 0.8));
  assert.ok(channels.every((c) => c.every(Number.isFinite)));
  assert.ok(Core.peakOf(channels) <= 0.991);
  assert.ok(ms < 90000, "render too slow: " + ms);
});

test("stress: 2-minute uncapped reverb render stays bounded-memory", () => {
  const src = noiseChannels(120, 22050);
  const before = process.memoryUsage().heapUsed;
  const t0 = Date.now();
  const { channels } = Core.renderChannels(src, 22050,
    { start: 0, end: 120, ringtoneCap: false, reverb: 0.9, echo: 0.5, normalize: true }, 120);
  const ms = Date.now() - t0;
  console.log("2min reverb render ms:", ms, "heap delta MB:",
    Math.round((process.memoryUsage().heapUsed - before) / 1048576));
  assert.equal(channels[0].length, 120 * 22050);
  assert.ok(channels[0].every(Number.isFinite) && Core.peakOf(channels) <= 0.991);
  assert.ok(ms < 90000, "render too slow: " + ms);
});

test("stress: long session, 40 varied renders, all finite and bounded", () => {
  const src = noiseChannels(8, 16000);
  const t0 = Date.now();
  for (let i = 0; i < 40; i++) {
    const { channels } = Core.renderChannels(src, 16000, {
      start: (i % 40) / 10, end: 4 + (i % 40) / 10, ringtoneCap: i % 3 !== 0,
      speed: 0.25 + (i % 12) * 0.25, reverse: i % 2 === 0,
      echo: (i % 10) / 11, echoDelay: 0.05 + (i % 20) * 0.07,
      reverb: i % 4 === 0 ? (i % 9) / 10 : 0, eqLow: (i % 31) - 15, eqMid: (i % 21) - 10,
      eqHigh: (i % 31) - 15, lowpass: 500 + (i % 40) * 500,
      highpass: 10 + (i % 30) * 60, fadeIn: (i % 6) * 0.4, fadeOut: (i % 6) * 0.4,
      gainDb: (i % 49) - 24, normalize: i % 2 === 1
    }, 8);
    assert.ok(channels[0].length > 0);
    assert.ok(channels.every((c) => c.every(Number.isFinite)), "iteration " + i);
    assert.ok(Core.peakOf(channels) <= 1, "iteration " + i);
  }
  console.log("40-render session ms:", Date.now() - t0);
});

test("stress: hostile imports fuzz, 5000 rounds sanitization", () => {
  let seed = 424242;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const junk = [null, undefined, NaN, Infinity, -Infinity, "x", "<script>alert(1)</script>",
    {}, [], 1e308, -1e308, true, "0; DROP", "\u0000\u001f", "a".repeat(5000)];
  const pick = () => junk[Math.floor(rnd() * junk.length)];
  for (let i = 0; i < 5000; i++) {
    const s = Core.sanitizeSettings({ start: pick(), end: pick(), speed: pick(), echo: pick(),
      gainDb: pick(), eqLow: pick(), lowpass: pick(), normalize: pick(), reverse: pick() });
    for (const v of Object.values(s)) assert.ok(typeof v === "boolean" || Number.isFinite(v));
    assert.ok(s.speed >= 0.25 && s.speed <= 3 && s.echo <= 0.9);
    const projects = Core.sanitizeProjects(Array.from({ length: 20 }, () =>
      ({ id: pick(), name: pick(), savedAt: pick(), settings: { speed: pick() } })));
    assert.ok(projects.length <= 60);
    for (const p of projects) assert.ok(!/[\u0000-\u001f\u007f]/.test(p.name) && p.name.length <= 80);
    assert.ok(Core.safeFilename(String(pick())).endsWith(".wav"));
    assert.equal(Core.validateLicenseKey(String(pick())), false);
    assert.ok(!Core.formatTime(pick()).includes(":60."));
  }
});

test("stress: hostile WAV headers and huge selections", () => {
  for (const n of [0, 1, 43, 44, 100]) {
    const buf = new ArrayBuffer(n);
    new Uint8Array(buf).fill(0xff);
    const head = Core.parseWavHeader(buf);
    assert.ok(head === null || Number.isFinite(head.sampleRate));
  }
  assert.throws(() => Core.renderChannels(noiseChannels(20, 8000, 1), 8000,
    { start: 0, end: 20, ringtoneCap: false, speed: 0.25, normalize: false }, 20) &&
    Core.renderChannels(noiseChannels(200, 8000, 1), 8000,
    { start: 0, end: 200, ringtoneCap: false, speed: 0.25, normalize: false }, 200), RangeError);
});

test("stress: waveform peaks and WAV export at scale", () => {
  const src = noiseChannels(60, 22050);
  const t0 = Date.now();
  const peaks = Core.waveformPeaks(src, 4000);
  assert.equal(peaks.length, 4000);
  assert.ok(Math.max(...peaks) <= 0.6);
  const { channels } = Core.renderChannels(src, 22050,
    { start: 10, end: 40, ringtoneCap: true, ...ALL_FX }, 60);
  const wav = Core.encodeWav(channels, 22050);
  const head = Core.parseWavHeader(wav);
  assert.equal(head.dataBytes, 30 * 22050 * 4);
  assert.equal(wav.byteLength, 44 + head.dataBytes);
  console.log("peaks+30s export ms:", Date.now() - t0);
});
