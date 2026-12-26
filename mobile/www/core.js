/* ARJO Tune core audio logic. Copyright (c) A.R.J. All rights reserved. */
"use strict";
(function (global) {
  const clamp = (v, lo, hi) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return lo;
    return Math.min(hi, Math.max(lo, n));
  };
  const isNum = (v) => typeof v === "number" && Number.isFinite(v);

  const DEFAULT_SETTINGS = Object.freeze({
    start: 0, end: 0, fadeIn: 0.15, fadeOut: 0.3, gainDb: 0,
    normalize: true, speed: 1, reverse: false, echo: 0, echoDelay: 0.28,
    reverb: 0, lowpass: 18000, highpass: 20,
    eqLow: 0, eqMid: 0, eqHigh: 0, loop: true, ringtoneCap: true
  });

  function sanitizeSettings(raw) {
    const s = (raw && typeof raw === "object" && !Array.isArray(raw)) ? raw : {};
    const out = { ...DEFAULT_SETTINGS };
    const num = (key, lo, hi) => {
      const v = Number(s[key]);
      out[key] = Number.isFinite(v) && s[key] !== null && s[key] !== "" && typeof s[key] !== "boolean"
        ? clamp(v, lo, hi) : DEFAULT_SETTINGS[key];
    };
    num("start", 0, 86400); num("end", 0, 86400);
    num("fadeIn", 0, 10); num("fadeOut", 0, 10);
    num("gainDb", -24, 24); num("speed", 0.25, 3);
    num("echo", 0, 0.9); num("echoDelay", 0.05, 1.5);
    num("reverb", 0, 0.9); num("lowpass", 200, 20000);
    num("highpass", 10, 2000);
    num("eqLow", -15, 15); num("eqMid", -15, 15); num("eqHigh", -15, 15);
    out.normalize = s.normalize === true ? true : s.normalize === false ? false : DEFAULT_SETTINGS.normalize;
    out.reverse = s.reverse === true;
    out.loop = s.loop !== false;
    out.ringtoneCap = s.ringtoneCap !== false;
    if (out.end > 0 && out.end <= out.start) out.end = out.start + 0.05;
    return out;
  }

  function sanitizeText(v, max) {
    if (typeof v !== "string") return "";
    return v.replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, max || 120).trim();
  }

  function sanitizeProject(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const name = sanitizeText(raw.name, 80);
    if (!name) return null;
    const id = sanitizeText(raw.id, 64) || ("p" + Math.abs(hashCode(name + String(raw.savedAt || ""))));
    return {
      id,
      name,
      sourceName: sanitizeText(raw.sourceName, 160),
      duration: clamp(raw.duration, 0, 86400),
      sampleRate: Math.round(clamp(raw.sampleRate, 0, 384000)),
      channels: Math.round(clamp(raw.channels, 0, 8)),
      savedAt: clamp(raw.savedAt, 0, 4102444800000),
      settings: sanitizeSettings(raw.settings)
    };
  }
  function sanitizeProjects(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set(); const out = [];
    for (const item of raw.slice(0, 200)) {
      const p = sanitizeProject(item);
      if (p && !seen.has(p.id)) { seen.add(p.id); out.push(p); }
      if (out.length >= 60) break;
    }
    return out.sort((a, b) => b.savedAt - a.savedAt);
  }
  function hashCode(str) {
    let h = 5381;
    for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
    return h;
  }

  /* License key: ARJO-XXXX-XXXX-XXXX with a checksum group. This is an
     offline entitlement format check only; payment is never faked in-app. */
  function licenseChecksum(body) {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let h = 7;
    for (const ch of body) h = (h * 31 + ch.charCodeAt(0)) % 1048576;
    let out = "";
    for (let i = 0; i < 4; i++) { out += alphabet[h % alphabet.length]; h = Math.floor(h / alphabet.length) + 13; }
    return out;
  }
  function validateLicenseKey(key) {
    if (typeof key !== "string") return false;
    const m = key.trim().toUpperCase().match(/^ARJO-([A-Z2-9]{4})-([A-Z2-9]{4})-([A-Z2-9]{4})$/);
    if (!m) return false;
    return licenseChecksum(m[1] + m[2]) === m[3];
  }
  /* No key generator ships in the app: keys are issued by A.R.J outside
     the client, and only the format/checksum validation lives here. */

  function formatTime(sec) {
    if (!isNum(sec) || sec < 0) sec = 0;
    /* Round to centiseconds first so 59.999 shows 1:00.00, never 0:60.00. */
    const totalCs = Math.round(sec * 100);
    const m = Math.floor(totalCs / 6000);
    const s = (totalCs - m * 6000) / 100;
    return m + ":" + s.toFixed(2).padStart(5, "0");
  }
  /* Sample clamp: non-finite samples become silence, never full-scale. */
  const clampSample = (v) => Number.isFinite(v) ? Math.min(1, Math.max(-1, v)) : 0;
  const MAX_RENDER_SECONDS = 600;
  /* Shared export ceiling: the desktop Save-As IPC enforces the same
     200 MB, so the UI refuses oversize renders before encoding instead
     of failing generically after allocating the whole WAV. */
  const MAX_EXPORT_BYTES = 200 * 1024 * 1024;
  /* Android native save bridge ceiling: the whole WAV crosses the
     WebView bridge as one base64 string and is held again in Java, so
     cap that string at about 70 MB (about 52 MB of WAV) and refuse
     honestly instead of risking an out-of-memory kill mid-export. The
     Java shell enforces the identical limit. */
  const MAX_NATIVE_BASE64_CHARS = 70 * 1024 * 1024;
  function nativeBase64TooLarge(byteLength) {
    return Math.ceil(byteLength / 3) * 4 > MAX_NATIVE_BASE64_CHARS;
  }
  /* Import ceilings: WAV duration is estimable from its header before
     decode, so WAV may be up to 120 MB; compressed formats expand to
     uncompressed audio of unknown length, so they stop at 40 MB. */
  const MAX_WAV_IMPORT_BYTES = 120 * 1024 * 1024;
  const MAX_COMPRESSED_IMPORT_BYTES = 40 * 1024 * 1024;
  function isWavBytes(input) {
    const b = input instanceof Uint8Array ? input
      : (input && typeof input.byteLength === "number" ? new Uint8Array(input) : null);
    if (!b || b.length < 12) return false;
    const tag = (o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
    return tag(0) === "RIFF" && tag(8) === "WAVE";
  }
  function importSizeRefusal(size, isWav) {
    if (size > MAX_WAV_IMPORT_BYTES)
      return "That file is larger than 120 MB. Choose a shorter clip.";
    if (!isWav && size > MAX_COMPRESSED_IMPORT_BYTES)
      return "That compressed audio file is larger than 40 MB. Decoded " +
        "audio expands in memory, so import a shorter clip or a WAV file.";
    return null;
  }
  function wavExportBytes(channels) {
    const numCh = Math.max(1, Math.min(2, channels ? channels.length : 0));
    const len = channels && channels[0] ? channels[0].length : 0;
    return 44 + len * numCh * 2;
  }
  function safeFilename(name, fallback) {
    const base = sanitizeText(name, 80).replace(/\.[a-z0-9]{1,5}$/i, "")
      .replace(/[^a-zA-Z0-9 _-]+/g, "").trim().replace(/\s+/g, "-");
    let fileBase = base || fallback || "arjo-tune";
    /* Windows reserved device names cannot be saved even with .wav. */
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(fileBase)) fileBase = "arjo-" + fileBase;
    return fileBase + ".wav";
  }

  function clampSelection(start, end, duration) {
    const d = Math.max(0, Number(duration) || 0);
    let a = clamp(start, 0, d), b = clamp(end, 0, d);
    if (b <= a) b = Math.min(d, a + 0.05);
    if (b <= a) a = Math.max(0, b - 0.05);
    return { start: a, end: b };
  }

  /* ---- DSP on arrays of Float32Array channels ---- */
  function copyChannels(channels) { return channels.map((c) => Float32Array.from(c)); }
  function peakOf(channels) {
    let peak = 0;
    for (const ch of channels) for (let i = 0; i < ch.length; i++) {
      const a = Math.abs(ch[i]); if (Number.isFinite(a) && a > peak) peak = a;
    }
    return peak;
  }
  function trimChannels(channels, sampleRate, start, end) {
    const len = channels[0] ? channels[0].length : 0;
    const a = Math.max(0, Math.floor(start * sampleRate));
    const b = Math.min(len, Math.ceil(end * sampleRate));
    return channels.map((c) => c.slice(a, Math.max(a, b)));
  }
  function reverseChannels(channels) {
    return channels.map((c) => Float32Array.from(c).reverse());
  }
  function speedChannels(channels, speed) {
    const rate = clamp(speed, 0.25, 3);
    if (Math.abs(rate - 1) < 1e-6) return copyChannels(channels);
    return channels.map((c) => {
      const outLen = c.length ? Math.max(1, Math.floor(c.length / rate)) : 0;
      const out = new Float32Array(outLen);
      for (let i = 0; i < outLen; i++) {
        const pos = i * rate, idx = Math.floor(pos), frac = pos - idx;
        const a = c[idx] || 0, b = c[Math.min(c.length - 1, idx + 1)] || 0;
        out[i] = a + (b - a) * frac;
      }
      return out;
    });
  }
  function applyFades(channels, sampleRate, fadeIn, fadeOut) {
    const len = channels[0] ? channels[0].length : 0;
    let fi = Math.min(len, Math.round(clamp(fadeIn, 0, 10) * sampleRate));
    let fo = Math.min(len, Math.round(clamp(fadeOut, 0, 10) * sampleRate));
    /* Overlapping fades on a short clip scale down proportionally instead
       of multiplying through each other and crushing the middle. */
    if (fi + fo > len && fi + fo > 0) {
      const scale = len / (fi + fo);
      fi = Math.floor(fi * scale); fo = Math.floor(fo * scale);
    }
    for (const ch of channels) {
      for (let i = 0; i < fi; i++) ch[i] *= (i + 1) / (fi + 1);
      for (let i = 0; i < fo; i++) ch[len - 1 - i] *= (i + 1) / (fo + 1);
    }
    return channels;
  }
  function applyGainNormalize(channels, gainDb, normalize) {
    let factor = Math.pow(10, clamp(gainDb, -24, 24) / 20);
    if (normalize) {
      const peak = peakOf(channels);
      if (peak > 0.001) {
        /* Cap the normalize boost at +24 dB so near-silence is not blown up,
           and cap the combined factor so normalize + gain never hard-clips. */
        factor *= Math.min(0.95 / peak, Math.pow(10, 24 / 20));
        if (peak * factor > 0.99) factor = 0.99 / peak;
      }
    }
    for (const ch of channels) for (let i = 0; i < ch.length; i++) {
      ch[i] = clampSample(ch[i] * factor);
    }
    return channels;
  }
  function applyEcho(channels, sampleRate, amount, delaySec) {
    const mix = clamp(amount, 0, 0.9);
    if (mix <= 0) return channels;
    const delay = Math.max(1, Math.round(clamp(delaySec, 0.05, 1.5) * sampleRate));
    const feedback = Math.min(0.65, mix * 0.75);
    return channels.map((c) => {
      const out = Float32Array.from(c);
      for (let i = delay; i < out.length; i++) out[i] += out[i - delay] * feedback;
      for (let i = 0; i < out.length; i++) out[i] = clampSample(out[i] * (1 - mix * 0.25));
      return out;
    });
  }
  /* Generated exponentially-decaying noise impulse response, convolved in
     blocks. This is a reverb-like space, labelled honestly in the guide. */
  function makeImpulse(sampleRate, seconds, decay, seed) {
    const len = Math.max(1, Math.floor(sampleRate * clamp(seconds, 0.1, 3)));
    const ir = new Float32Array(len);
    let state = (seed >>> 0) || 22222;
    const rnd = () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 4294967296 * 2 - 1; };
    for (let i = 0; i < len; i++) ir[i] = rnd() * Math.pow(1 - i / len, clamp(decay, 0.5, 6));
    return ir;
  }
  /* Iterative FFT convolution: exact convolution with the generated impulse
     response, fast enough for multi-minute clips. */
  function fft(re, im, invert) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        let t = re[i]; re[i] = re[j]; re[j] = t;
        t = im[i]; im[i] = im[j]; im[j] = t;
      }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = 2 * Math.PI / len * (invert ? 1 : -1);
      const wr = Math.cos(ang), wi = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let cwr = 1, cwi = 0;
        for (let j = 0; j < len / 2; j++) {
          const ur = re[i + j], ui = im[i + j];
          const vr = re[i + j + len / 2] * cwr - im[i + j + len / 2] * cwi;
          const vi = re[i + j + len / 2] * cwi + im[i + j + len / 2] * cwr;
          re[i + j] = ur + vr; im[i + j] = ui + vi;
          re[i + j + len / 2] = ur - vr; im[i + j + len / 2] = ui - vi;
          const nextWr = cwr * wr - cwi * wi;
          cwi = cwr * wi + cwi * wr; cwr = nextWr;
        }
      }
    }
    if (invert) { const inv = 1 / n; for (let i = 0; i < n; i++) { re[i] *= inv; im[i] *= inv; } }
  }
  /* Overlap-add FFT convolution in bounded blocks: exact convolution with
     memory independent of clip length (a single whole-clip FFT on a long
     uncapped clip would allocate gigabytes). */
  function convolve(signal, ir) {
    const out = new Float32Array(signal.length); /* bounded: half the wet-buffer memory */
    if (!signal.length || !ir.length) return out;
    /* Block near the impulse length keeps FFT size ~2x block: fast for
       short clips and still bounded for long ones. */
    let BLOCK = 32768;
    while (BLOCK < ir.length && BLOCK < 262144) BLOCK <<= 1;
    let size = 1;
    while (size < BLOCK + ir.length) size <<= 1;
    const hr = new Float64Array(size), hi = new Float64Array(size);
    hr.set(ir); fft(hr, hi, false);
    for (let start = 0; start < signal.length; start += BLOCK) {
      const take = Math.min(BLOCK, signal.length - start);
      const sr = new Float64Array(size), si = new Float64Array(size);
      for (let i = 0; i < take; i++) sr[i] = Number.isFinite(signal[start + i]) ? signal[start + i] : 0;
      fft(sr, si, false);
      for (let i = 0; i < size; i++) {
        const r = sr[i] * hr[i] - si[i] * hi[i];
        si[i] = sr[i] * hi[i] + si[i] * hr[i]; sr[i] = r;
      }
      fft(sr, si, true);
      const limit = Math.min(signal.length, start + take + ir.length - 1);
      for (let i = start; i < limit; i++) out[i] += sr[i - start];
    }
    return out;
  }
  function applyReverb(channels, sampleRate, amount) {
    const mix = clamp(amount, 0, 0.9);
    if (mix <= 0) return channels;
    const ir = makeImpulse(sampleRate, 1.6, 2.8, 987654321);
    let energy = 0;
    for (let i = 0; i < ir.length; i++) energy += ir[i] * ir[i];
    const norm = 0.55 / Math.sqrt(energy || 1);
    for (let i = 0; i < ir.length; i++) ir[i] *= norm;
    return channels.map((c) => {
      const wet = convolve(c, ir); // FFT convolution, exact and fast
      const out = new Float32Array(c.length);
      for (let i = 0; i < c.length; i++) out[i] = clampSample(c[i] * (1 - mix * 0.35) + wet[i] * mix);
      return out;
    });
  }
  function biquadCoeffs(type, freq, sampleRate, gainDb, q) {
    const f = clamp(freq, 10, sampleRate / 2 - 10);
    const w = 2 * Math.PI * f / sampleRate;
    const alpha = Math.sin(w) / (2 * (q || 0.7071));
    const cos = Math.cos(w);
    let b0, b1, b2, a0, a1, a2;
    if (type === "lowpass") { b0 = (1 - cos) / 2; b1 = 1 - cos; b2 = (1 - cos) / 2; a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha; }
    else if (type === "highpass") { b0 = (1 + cos) / 2; b1 = -(1 + cos); b2 = (1 + cos) / 2; a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha; }
    else if (type === "peaking") {
      const A = Math.pow(10, clamp(gainDb, -15, 15) / 40);
      b0 = 1 + alpha * A; b1 = -2 * cos; b2 = 1 - alpha * A;
      a0 = 1 + alpha / A; a1 = -2 * cos; a2 = 1 - alpha / A;
    } else if (type === "lowshelf" || type === "highshelf") {
      const A = Math.pow(10, clamp(gainDb, -15, 15) / 40);
      const sq = 2 * Math.sqrt(A) * alpha;
      if (type === "lowshelf") {
        b0 = A * ((A + 1) - (A - 1) * cos + sq); b1 = 2 * A * ((A - 1) - (A + 1) * cos);
        b2 = A * ((A + 1) - (A - 1) * cos - sq); a0 = (A + 1) + (A - 1) * cos + sq;
        a1 = -2 * ((A - 1) + (A + 1) * cos); a2 = (A + 1) + (A - 1) * cos - sq;
      } else {
        b0 = A * ((A + 1) + (A - 1) * cos + sq); b1 = -2 * A * ((A - 1) + (A + 1) * cos);
        b2 = A * ((A + 1) + (A - 1) * cos - sq); a0 = (A + 1) - (A - 1) * cos + sq;
        a1 = 2 * ((A - 1) - (A + 1) * cos); a2 = (A + 1) - (A - 1) * cos - sq;
      }
    } else throw new Error("Unknown filter type");
    return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
  }
  function applyBiquad(channels, coeffs) {
    return channels.map((c) => {
      const out = new Float32Array(c.length);
      let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
      for (let i = 0; i < c.length; i++) {
        const x = c[i];
        const y = coeffs.b0 * x + coeffs.b1 * x1 + coeffs.b2 * x2 - coeffs.a1 * y1 - coeffs.a2 * y2;
        out[i] = Number.isFinite(y) ? y : 0;
        x2 = x1; x1 = x; y2 = y1; y1 = out[i];
      }
      return out;
    });
  }
  function applyFiltersEq(channels, sampleRate, s) {
    let out = channels;
    if (s.highpass > 25) out = applyBiquad(out, biquadCoeffs("highpass", s.highpass, sampleRate));
    if (s.lowpass < 17500) out = applyBiquad(out, biquadCoeffs("lowpass", s.lowpass, sampleRate));
    if (Math.abs(s.eqLow) > 0.05) out = applyBiquad(out, biquadCoeffs("lowshelf", 180, sampleRate, s.eqLow));
    if (Math.abs(s.eqMid) > 0.05) out = applyBiquad(out, biquadCoeffs("peaking", 1000, sampleRate, s.eqMid, 0.9));
    if (Math.abs(s.eqHigh) > 0.05) out = applyBiquad(out, biquadCoeffs("highshelf", 6500, sampleRate, s.eqHigh));
    return out;
  }

  function renderChannels(sourceChannels, sampleRate, rawSettings, duration) {
    if (!Array.isArray(sourceChannels) || !sourceChannels.length ||
        !sourceChannels[0] || !sourceChannels[0].length ||
        !Number.isFinite(sampleRate) || sampleRate < 1000 || sampleRate > 384000) {
      throw new RangeError("No usable audio is loaded.");
    }
    const s = sanitizeSettings(rawSettings);
    const sel = clampSelection(s.start, s.end || duration, duration);
    /* Estimate the rendered length BEFORE reverse/speed allocate anything:
       0.25x on a 30-minute import would otherwise allocate gigabytes and
       only then hit the 10-minute refusal below. */
    const trimmedLen = Math.max(0, Math.min(sourceChannels[0].length,
      Math.ceil(sel.end * sampleRate)) - Math.floor(sel.start * sampleRate));
    const estLen = Math.floor(trimmedLen / s.speed);
    if (!s.ringtoneCap && estLen > MAX_RENDER_SECONDS * sampleRate) {
      throw new RangeError("That selection renders longer than 10 minutes. " +
        "Shorten the selection, raise Speed, or turn the ringtone cap on.");
    }
    /* Compute the exact sample window first. With the ringtone cap only
       the first 30 s after speed survives (the last part of the selection
       when reversed), so slice that window directly from the source
       instead of copying the whole selection and discarding most of it
       on every control change. The window is sample-identical to the
       old trim-then-cap result. */
    const srcLen = sourceChannels[0].length;
    let winA = Math.max(0, Math.floor(sel.start * sampleRate));
    let winB = Math.min(srcLen, Math.ceil(sel.end * sampleRate));
    if (s.ringtoneCap && estLen > 30 * sampleRate) {
      const keep = Math.ceil(30 * sampleRate * s.speed) + 2;
      if (s.reverse) winA = Math.max(winA, winB - keep);
      else winB = Math.min(winB, winA + keep);
    }
    let out = sourceChannels.map((c) => c.slice(winA, Math.max(winA, winB)));
    if (s.reverse) out = reverseChannels(out);
    out = speedChannels(out, s.speed);
    /* The ringtone cap limits the exported clip, so it applies after speed:
       0.25x must not turn a 30 s cap into a 120 s export. */
    if (s.ringtoneCap) {
      const maxLen = Math.floor(30 * sampleRate);
      if (out[0] && out[0].length > maxLen) out = out.map((c) => c.slice(0, maxLen));
    }
    if (out[0] && out[0].length > MAX_RENDER_SECONDS * sampleRate) {
      throw new RangeError("That selection renders longer than 10 minutes. " +
        "Shorten the selection, raise Speed, or turn the ringtone cap on.");
    }
    out = applyFiltersEq(out, sampleRate, s);
    out = applyEcho(out, sampleRate, s.echo, s.echoDelay);
    out = applyReverb(out, sampleRate, s.reverb);
    applyFades(out, sampleRate, s.fadeIn, s.fadeOut);
    applyGainNormalize(out, s.gainDb, s.normalize);
    return { channels: out, settings: s, selection: sel };
  }

  function waveformPeaks(channels, buckets) {
    const n = Math.max(1, Math.min(4000, Math.round(buckets) || 1));
    const len = channels[0] ? channels[0].length : 0;
    const peaks = new Float32Array(n);
    if (!len) return peaks;
    const per = len / n;
    for (let b = 0; b < n; b++) {
      const a = Math.floor(b * per), z = Math.max(a + 1, Math.floor((b + 1) * per));
      let peak = 0;
      for (const ch of channels) for (let i = a; i < Math.min(z, len); i++) {
        const v = Math.abs(ch[i]); if (Number.isFinite(v) && v > peak) peak = v;
      }
      peaks[b] = peak;
    }
    return peaks;
  }

  function encodeWav(channels, sampleRate) {
    const numCh = Math.max(1, Math.min(2, channels.length));
    const len = channels[0] ? channels[0].length : 0;
    if (!len) throw new RangeError("Nothing to export: the rendered clip is empty.");
    sampleRate = Math.round(clamp(sampleRate, 1000, 384000));
    const bytesPerSample = 2, blockAlign = numCh * bytesPerSample;
    if (len * blockAlign > 0xffffffff - 36) throw new RangeError("Clip is too large for a WAV file.");
    const buffer = new ArrayBuffer(44 + len * blockAlign);
    const view = new DataView(buffer);
    const writeStr = (off, str) => { for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i)); };
    writeStr(0, "RIFF"); view.setUint32(4, 36 + len * blockAlign, true);
    writeStr(8, "WAVE"); writeStr(12, "fmt ");
    view.setUint32(16, 16, true); view.setUint16(20, 1, true);
    view.setUint16(22, numCh, true); view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * blockAlign, true);
    view.setUint16(32, blockAlign, true); view.setUint16(34, 16, true);
    writeStr(36, "data"); view.setUint32(40, len * blockAlign, true);
    let off = 44;
    for (let i = 0; i < len; i++) for (let c = 0; c < numCh; c++) {
      const v = clampSample(channels[c][i] || 0);
      view.setInt16(off, Math.round(v < 0 ? v * 32768 : v * 32767), true);
      off += 2;
    }
    return buffer;
  }
  function parseWavHeader(buffer) {
    if (!buffer || buffer.byteLength < 44) return null;
    const v = new DataView(buffer);
    const str = (o, n) => Array.from({ length: n }, (_, i) => String.fromCharCode(v.getUint8(o + i))).join("");
    if (str(0, 4) !== "RIFF" || str(8, 4) !== "WAVE") return null;
    return {
      channels: v.getUint16(22, true), sampleRate: v.getUint32(24, true),
      bitsPerSample: v.getUint16(34, true), dataBytes: v.getUint32(40, true)
    };
  }
  /* Pre-decode duration estimate for WAV input, so an over-long WAV is
     refused before decodeAudioData allocates the uncompressed audio.
     Returns null when the header cannot support a trustworthy estimate
     (non-WAV, zero fields, or a data size beyond the actual file). */
  function estimateWavSeconds(buffer) {
    const h = parseWavHeader(buffer);
    if (!h || !h.channels || !h.sampleRate || !h.bitsPerSample || !h.dataBytes) return null;
    if (h.dataBytes > buffer.byteLength) return null;
    const bytesPerSecond = h.sampleRate * h.channels * (h.bitsPerSample / 8);
    return bytesPerSecond > 0 ? h.dataBytes / bytesPerSecond : null;
  }

  function demoTone(sampleRate) {
    const sr = Math.round(clamp(sampleRate || 44100, 8000, 96000)), seconds = 8;
    const left = new Float32Array(sr * seconds), right = new Float32Array(sr * seconds);
    const notes = [261.63, 329.63, 392.0, 523.25, 392.0, 329.63, 440.0, 523.25];
    for (let n = 0; n < notes.length; n++) {
      const start = Math.floor(n * sr), freq = notes[n];
      for (let i = 0; i < sr; i++) {
        const t = i / sr, env = Math.min(1, i / (sr * 0.03)) * Math.exp(-t * 1.6);
        const v = (Math.sin(2 * Math.PI * freq * t) * 0.55 +
          Math.sin(2 * Math.PI * freq * 2 * t) * 0.18) * env;
        left[start + i] = v; right[start + i] = v * 0.92;
      }
    }
    return { channels: [left, right], sampleRate: sr, duration: seconds };
  }


  /* Save a binary export (WAV) through the real platform path.
     Android WebView/Capacitor cannot download blob: URLs, so an
     a[download] click there silently saves nothing while the UI said
     "Exported" — false success. Order: Capacitor Filesystem (base64
     CACHE write) + Share with files:[uri] (never a file:// url), then
     the desktop Save-As bridge (cancel/write result reported back),
     then an honest "no-native-save" inside a native shell without a
     save path, and only then a browser download.
     Result: {ok, cancelled, busy, unconfirmed, reason}. */
  let binarySaveBusy = false;
  function bytesToBase64(bytes) {
    let binary = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk)
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    return btoa(binary);
  }
  function saveBinaryFile(env, name, mime, bytes) {
    env = env || {};
    const win = env.window || {};
    if (!bytes || !bytes.length) return Promise.resolve({ ok: false, reason: "failed" });
    if (binarySaveBusy) return Promise.resolve({ ok: false, busy: true, reason: "busy" });
    const nativeSave = win.ArjNativeSave;
    if (nativeSave && typeof nativeSave.saveBase64 === "function") {
      /* Refuse before encoding: building a >70 MB base64 string just to
         have the shell reject it is the memory spike being avoided. */
      if (nativeBase64TooLarge(bytes.length))
        return Promise.resolve({ ok: false, tooLarge: true, reason: "too-large" });
      /* Shipped Android manual WebView shell: system save dialog via
         ACTION_CREATE_DOCUMENT. The shell decodes the base64 and writes
         on a background thread, then calls __arjBinarySaved(ok,
         cancelled) only after the write finished. Cancel and failure
         are reported honestly; a timeout guard and a cleared callback
         mean a lost result can never wedge later exports. */
      binarySaveBusy = true;
      return new Promise((resolve) => {
        let settled = false;
        const finish = (r) => {
          if (settled) return; settled = true;
          clearTimeout(timer);
          if (win.__arjBinarySaved === callback) win.__arjBinarySaved = null;
          binarySaveBusy = false;
          resolve(r);
        };
        const callback = (ok, cancelled, reason) => finish(ok
          ? { ok: true, reason: "native" }
          : reason === "too-large" ? { ok: false, tooLarge: true, reason: "too-large" }
          : cancelled ? { ok: false, cancelled: true, reason: "cancelled" }
          : { ok: false, reason: "failed" });
        const timer = (env.setTimeout || setTimeout)(
          () => finish({ ok: false, reason: "failed" }), 600000);
        win.__arjBinarySaved = callback;
        try {
          nativeSave.saveBase64(name, mime,
            bytesToBase64(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)));
        } catch (e) { finish({ ok: false, reason: "failed" }); }
      });
    }
    const plugins = win.Capacitor && win.Capacitor.Plugins;
    const desktop = win.arjoTuneDesktop;
    const hasDesktop = !!(desktop && typeof desktop.saveExport === "function");
    if ((plugins && plugins.Filesystem && plugins.Share) || hasDesktop) {
      binarySaveBusy = true;
      const done = (r) => { binarySaveBusy = false; return r; };
      let base64;
      try { base64 = bytesToBase64(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)); }
      catch (e) { return Promise.resolve(done({ ok: false, reason: "failed" })); }
      if (hasDesktop && !(plugins && plugins.Filesystem)) {
        return Promise.resolve()
          .then(() => desktop.saveExport({ name, mime, base64 }))
          .then((v) => {
            if (v && (v.canceled || v.cancelled)) return done({ ok: false, cancelled: true, reason: "cancelled" });
            if (v && v.ok === false) return done({ ok: false, reason: "failed" });
            if (v && v.status === "canceled") return done({ ok: false, cancelled: true, reason: "cancelled" });
            if (v && (v.ok === true || v.status === "saved")) return done({ ok: true, reason: "native" });
            return done({ ok: false, reason: "failed" });
          })
          .catch(() => done({ ok: false, reason: "failed" }));
      }
      const fs = plugins.Filesystem, share = plugins.Share;
      let written = false;
      const unique = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
      const cacheName = /\.[^.]+$/.test(name)
        ? name.replace(/\.[^.]+$/, "-" + unique + "$&") : name + "-" + unique;
      const cleanupNow = () => (!written || !fs.deleteFile) ? Promise.resolve()
        : Promise.resolve(fs.deleteFile({ path: cacheName, directory: "CACHE" })).catch(() => {});
      const cleanupLater = () => { (env.setTimeout || setTimeout)(() => cleanupNow(), 60000); };
      return Promise.resolve()
        .then(() => fs.writeFile({ path: cacheName, data: base64, directory: "CACHE" }))
        .then((w) => {
          written = true;
          const uri = w && w.uri;
          if (!uri) throw new Error("no uri");
          return share.share({ title: name, dialogTitle: "Save " + name, files: [uri] });
        })
        .then(() => { cleanupLater(); return done({ ok: true, reason: "share" }); })
        .catch((e) => {
          const cancelled = /cancel|abort/i.test(String((e && (e.message || e.code)) || e || ""));
          if (cancelled) { cleanupLater(); return done({ ok: false, cancelled: true, unconfirmed: true, reason: "cancelled" }); }
          return cleanupNow().then(() => done({ ok: false, reason: "failed" }));
        });
    }
    if (win.Capacitor || win.ArjNative || win.ArjNativeSave || win.arjoTuneDesktop) {
      return Promise.resolve({ ok: false, reason: "no-native-save" });
    }
    try {
      const blob = new env.Blob([bytes], { type: mime });
      const url = env.URL.createObjectURL(blob);
      const a = env.document.createElement("a");
      a.href = url; a.download = name;
      env.document.body.appendChild(a); a.click(); a.remove();
      (env.setTimeout || setTimeout)(() => env.URL.revokeObjectURL(url), 60000);
      return Promise.resolve({ ok: true, reason: "download" });
    } catch (e) { return Promise.resolve({ ok: false, reason: "failed" }); }
  }

  const api = {
    clamp, DEFAULT_SETTINGS, sanitizeSettings, sanitizeText, sanitizeProject,
    sanitizeProjects, validateLicenseKey, formatTime,
    safeFilename, clampSelection, clampSample, MAX_RENDER_SECONDS, MAX_EXPORT_BYTES,
    MAX_NATIVE_BASE64_CHARS, nativeBase64TooLarge,
    MAX_WAV_IMPORT_BYTES, MAX_COMPRESSED_IMPORT_BYTES, isWavBytes, importSizeRefusal,
    wavExportBytes, estimateWavSeconds, peakOf, trimChannels, reverseChannels,
    speedChannels, applyFades, applyGainNormalize, applyEcho, makeImpulse,
    applyReverb, convolve, biquadCoeffs, applyBiquad, renderChannels, waveformPeaks,
    encodeWav, parseWavHeader, demoTone, saveBinaryFile
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.ARJOTuneCore = api;
})(typeof window !== "undefined" ? window : globalThis);
