/* ARJO Tune application. Copyright (c) A.R.J. All rights reserved. */
"use strict";
(function () {
  const Core = window.ARJOTuneCore;
  const $ = (id) => document.getElementById(id);
  const LS_PROJECTS = "arjo-tune-projects-v1";
  const LS_LICENSE = "arjo-tune-license-v1";
  const MAX_FILE_BYTES = Core.MAX_WAV_IMPORT_BYTES;
  const MAX_COMPRESSED_FILE_BYTES = Core.MAX_COMPRESSED_IMPORT_BYTES;
  const MAX_DECODED_SECONDS = 1800; /* 30 min: decoded audio is uncompressed */
  const MAX_RECORD_SECONDS = 600;
  const MAX_RECORD_BYTES = 80 * 1024 * 1024;

  const state = {
    view: "studio", history: ["studio"],
    source: null, /* {channels, sampleRate, duration, name} */
    settings: { ...Core.DEFAULT_SETTINGS, loop: true, ringtoneCap: true },
    rendered: null, dirty: false, playing: false,
    audioCtx: null, sourceNode: null, startedAt: 0, raf: 0,
    recorder: null, recordStream: null, recordChunks: [], recording: false,
    recordPending: false, recordDiscard: false, recordTimer: 0, recordBytes: 0,
    projects: loadProjects(), pro: false, pendingAction: null, confirmQueue: [], renderTimer: 0, renderPending: false, closed: false,
    lastDeleted: null, renderError: "", playToken: 0, pauseOffset: 0
  };

  function backupRawProjects(raw) {
    /* Keep the FIRST backup: a later corrupt write must never overwrite
       the earliest recoverable copy. */
    try {
      if (!localStorage.getItem(LS_PROJECTS + "-backup")) {
        localStorage.setItem(LS_PROJECTS + "-backup", raw);
      }
    } catch { /* storage unavailable: nothing more can be done */ }
  }
  function loadProjects() {
    let raw = null;
    try { raw = localStorage.getItem(LS_PROJECTS); } catch { return []; }
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      const clean = Core.sanitizeProjects(parsed);
      /* Non-array data, or entries sanitization had to drop, are preserved
         verbatim before any later save can overwrite them. */
      if (!Array.isArray(parsed) || clean.length < parsed.length) backupRawProjects(raw);
      return clean;
    } catch { backupRawProjects(raw); return []; }
  }
  /* Multi-tab safety: another tab may have saved/deleted since this tab
     loaded. Every mutation re-reads storage first so it can never clobber
     a draft it has not seen. Corrupt storage is backed up, then this
     tab's in-memory list is the base (the backup keeps the raw bytes). */
  function freshProjects() {
    let raw = null;
    try { raw = localStorage.getItem(LS_PROJECTS); } catch { return state.projects; }
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) { backupRawProjects(raw); return state.projects; }
      return Core.sanitizeProjects(parsed);
    } catch { backupRawProjects(raw); return state.projects; }
  }
  /* Transactional: persist the candidate list first; only commit it to
     memory when storage accepted it, so a quota failure never diverges
     memory from disk or silently drops an overwritten/deleted draft. */
  function persistProjects(next) {
    try { localStorage.setItem(LS_PROJECTS, JSON.stringify(next)); }
    catch { setStatus("Storage is full or unavailable; nothing was changed."); return false; }
    state.projects = next;
    return true;
  }
  function setStatus(msg) {
    const el = $("status"); el.textContent = msg;
    el.classList.remove("status-pop"); void el.offsetWidth; el.classList.add("status-pop");
  }

  /* ---------- settings binding ---------- */
  const sliders = ["fadeIn","fadeOut","gainDb","speed","echo","echoDelay","reverb","lowpass","highpass","eqLow","eqMid","eqHigh"];
  const checks = ["normalize","reverse","loop","ringtoneCap"];
  const labels = {
    fadeIn: (v) => v.toFixed(2) + " s", fadeOut: (v) => v.toFixed(2) + " s",
    gainDb: (v) => (v > 0 ? "+" : "") + v.toFixed(1) + " dB",
    speed: (v) => v.toFixed(2) + "x", echo: (v) => Math.round(v * 100) + "%",
    echoDelay: (v) => v.toFixed(2) + " s", reverb: (v) => Math.round(v * 100) + "%",
    lowpass: (v) => Math.round(v) + " Hz", highpass: (v) => Math.round(v) + " Hz",
    eqLow: (v) => (v > 0 ? "+" : "") + v.toFixed(1) + " dB",
    eqMid: (v) => (v > 0 ? "+" : "") + v.toFixed(1) + " dB",
    eqHigh: (v) => (v > 0 ? "+" : "") + v.toFixed(1) + " dB"
  };
  function syncControls() {
    for (const id of sliders) { $(id).value = state.settings[id]; $(id + "Out").textContent = labels[id](Number(state.settings[id])); }
    for (const id of checks) $(id).checked = !!state.settings[id];
    $("start").value = state.settings.start.toFixed(3);
    $("end").value = state.settings.end.toFixed(3);
  }
  function readControls(markDirty, deferRender) {
    for (const id of sliders) state.settings[id] = Number($(id).value);
    for (const id of checks) state.settings[id] = $(id).checked;
    state.settings.start = Number($("start").value) || 0;
    state.settings.end = Number($("end").value) || 0;
    state.settings = Core.sanitizeSettings(state.settings);
    for (const id of sliders) $(id + "Out").textContent = labels[id](Number(state.settings[id]));
    if (markDirty && state.source) state.dirty = true;
    if (deferRender) {
      /* Slider drag: label and waveform follow live, but the expensive
         render (which stops and restarts playback) waits for release.
         renderPending stays set with no timer, so play/export/save
         flushRender() first and can never use the stale render. */
      clearTimeout(state.renderTimer);
      state.renderPending = true;
    } else scheduleRender();
    drawWave();
  }
  for (const id of sliders) {
    $(id).addEventListener("input", () => readControls(true, true));
    /* Release (or keyboard commit): render once with the final value;
       render() restarts playback if it was playing, as before. */
    $(id).addEventListener("change", () => { readControls(true, true); render(); });
  }
  for (const id of checks) $(id).addEventListener("input", () => readControls(true));
  for (const id of ["start", "end"]) $(id).addEventListener("change", () => { readControls(true); syncControls(); });

  /* ---------- rendering ---------- */
  function scheduleRender() {
    clearTimeout(state.renderTimer);
    state.renderPending = true;
    state.renderTimer = setTimeout(render, 90);
  }
  /* Export/play/save must never use a stale render from before the last
     control change still sitting in the debounce window. */
  function flushRender() {
    if (state.renderPending) { clearTimeout(state.renderTimer); render(); }
  }
  function render() {
    state.renderPending = false;
    if (!state.source) { state.rendered = null; state.renderError = ""; updateTransport(); return null; }
    const wasPlaying = state.playing;
    if (wasPlaying) stopPlayback(false);
    state.pauseOffset = 0;
    let result;
    try {
      result = Core.renderChannels(state.source.channels, state.source.sampleRate,
        state.settings, state.source.duration);
    } catch (err) {
      state.rendered = null; state.renderError = err.message;
      updateTransport(); setStatus(err.message);
      return null;
    }
    state.renderError = "";
    state.rendered = result.channels;
    state.settings.start = result.selection.start;
    state.settings.end = result.selection.end;
    $("start").value = state.settings.start.toFixed(3);
    $("end").value = state.settings.end.toFixed(3);
    updateTransport();
    if (wasPlaying) startPlayback().catch((err) => setStatus("Playback failed: " + err.message));
    return state.rendered;
  }
  function renderedDuration() {
    if (!state.rendered || !state.source) return 0;
    return state.rendered[0].length / state.source.sampleRate;
  }
  function updateTransport() {
    const has = !!state.source;
    const canRender = has && !state.renderError;
    for (const id of ["playBtn","stopBtn","exportBtn","exportBtn2"]) $(id).disabled = !canRender;
    for (const id of ["saveProject","clearBtn"]) $(id).disabled = !has;
    $("playBtn").innerHTML = state.playing ? "&#10073;&#10073;" : "&#9654;";
    $("playBtn").classList.toggle("playing", state.playing);
    document.querySelector(".wave-wrap").classList.toggle("loaded", has);
    const sel = has ? (state.settings.end - state.settings.start) : 0;
    $("timeLabel").textContent = Core.formatTime(sel) + " selected / " +
      Core.formatTime(renderedDuration()) + " export";
    $("sourceMeta").textContent = has
      ? state.source.name + " - " + Core.formatTime(state.source.duration) + ", " +
        state.source.sampleRate + " Hz, " + state.source.channels.length + " channel(s)"
      : "No audio loaded";
    $("waveEmpty").hidden = has;
  }

  /* ---------- waveform ---------- */
  const wave = $("wave");
  let waveSize = { w: 800, h: 190 };
  let peaksCache = { source: null, buckets: 0, peaks: null };
  function measureWave() {
    waveSize = { w: wave.clientWidth || 800, h: wave.clientHeight || 190 };
  }
  measureWave();
  let waveObserver = null;
  if (typeof ResizeObserver !== "undefined") {
    waveObserver = new ResizeObserver(() => { measureWave(); peaksCache.buckets = 0; drawWave(); });
    waveObserver.observe(wave);
  }
  function drawWave(progress) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = waveSize.w, h = waveSize.h;
    if (wave.width !== Math.round(w * dpr)) { wave.width = Math.round(w * dpr); wave.height = Math.round(h * dpr); }
    const ctx = wave.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(242,193,78,.35)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke();
    if (!state.source) return;
    const buckets = Math.max(60, Math.floor(w / 3));
    if (peaksCache.source !== state.source || peaksCache.buckets !== buckets) {
      peaksCache = { source: state.source, buckets,
        peaks: Core.waveformPeaks(state.source.channels, buckets) };
    }
    const peaks = peaksCache.peaks;
    const dur = state.source.duration || 1;
    const selA = state.settings.start / dur * w, selB = state.settings.end / dur * w;
    const barW = w / buckets;
    for (let i = 0; i < buckets; i++) {
      const x = i * barW, amp = Math.max(2, peaks[i] * (h / 2 - 8));
      const inSel = x >= selA && x <= selB;
      const grad = ctx.createLinearGradient(0, h / 2 - amp, 0, h / 2 + amp);
      if (inSel) { grad.addColorStop(0, "#f2c14e"); grad.addColorStop(0.5, "#ff2a35"); grad.addColorStop(1, "#7a0208"); }
      else { grad.addColorStop(0, "rgba(216,185,138,.4)"); grad.addColorStop(1, "rgba(122,2,8,.4)"); }
      ctx.fillStyle = grad;
      ctx.fillRect(x + 0.5, h / 2 - amp, Math.max(1, barW - 1.5), amp * 2);
    }
    ctx.fillStyle = "#f2c14e";
    ctx.fillRect(selA - 1.5, 6, 3, h - 12); ctx.fillRect(selB - 1.5, 6, 3, h - 12);
    if (typeof progress === "number" && state.rendered) {
      const px = selA + progress * (selB - selA);
      ctx.fillStyle = "#f7e3ac"; ctx.fillRect(px - 1, 0, 2.5, h);
    }
  }
  let dragStart = null, dragStartX = 0, dragMoved = false, dragPrev = null;
  function waveTime(event) {
    const rect = wave.getBoundingClientRect();
    const ratio = Core.clamp((event.clientX - rect.left) / rect.width, 0, 1);
    return ratio * (state.source ? state.source.duration : 0);
  }
  wave.addEventListener("pointerdown", (e) => {
    if (!state.source) return;
    try { wave.setPointerCapture(e.pointerId); } catch { /* pointer already released */ }
    /* A tap without dragging must not destroy the current selection:
       remember it and only start selecting once the pointer really
       moves. */
    dragStart = waveTime(e); dragStartX = e.clientX; dragMoved = false;
    dragPrev = { start: state.settings.start, end: state.settings.end };
  });
  wave.addEventListener("pointermove", (e) => {
    if (dragStart === null || !state.source) return;
    if (!dragMoved && Math.abs(e.clientX - dragStartX) < 6) return;
    dragMoved = true;
    const t = waveTime(e);
    state.settings.start = Math.min(dragStart, t);
    state.settings.end = Math.max(dragStart, t);
    drawWave();
  });
  function finishDrag() {
    if (dragStart === null) return;
    dragStart = null;
    if (!dragMoved) { /* plain tap: selection untouched */
      if (dragPrev) { state.settings.start = dragPrev.start; state.settings.end = dragPrev.end; }
      dragPrev = null; drawWave(); return;
    }
    dragPrev = null;
    if (state.settings.end - state.settings.start < 0.05) {
      state.settings.end = Math.min(state.source.duration, state.settings.start + 0.05);
    }
    state.dirty = true; syncControls(); scheduleRender(); drawWave();
  }
  wave.addEventListener("pointerup", finishDrag);
  /* A cancelled/interrupted touch must end the drag, not leave selection
     following the next pointer move. */
  wave.addEventListener("pointercancel", finishDrag);
  window.addEventListener("resize", () => { measureWave(); drawWave(); });

  /* ---------- playback: one context, always cleaned up ---------- */
  function ensureContext() {
    if (!state.audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) throw new Error("Web Audio is not available on this device.");
      state.audioCtx = new AC();
    }
    return state.audioCtx;
  }
  async function startPlayback() {
    flushRender();
    if (!state.source || state.renderError) return;
    if (!state.rendered) render();
    if (!state.rendered) return;
    const token = ++state.playToken;
    const ctx = ensureContext();
    if (ctx.state === "suspended") await ctx.resume();
    if (token !== state.playToken) return; /* a newer start/stop won the race */
    stopNode();
    const buffer = ctx.createBuffer(state.rendered.length, state.rendered[0].length, state.source.sampleRate);
    state.rendered.forEach((ch, i) => buffer.copyToChannel(ch, i));
    const node = ctx.createBufferSource();
    node.buffer = buffer; node.loop = !!state.settings.loop;
    node.connect(ctx.destination);
    node.onended = () => { if (state.sourceNode === node && !node.loop) { state.playing = false; state.pauseOffset = 0; cancelAnimationFrame(state.raf); updateTransport(); drawWave(); } };
    const dur = renderedDuration() || 0;
    const offset = dur > 0 ? state.pauseOffset % dur : 0;
    state.sourceNode = node; state.startedAt = ctx.currentTime - offset; state.playing = true;
    node.start(0, offset); updateTransport(); tickProgress();
  }
  function pausePlayback() {
    if (state.playing && state.audioCtx) {
      const dur = renderedDuration() || 1;
      let p = state.audioCtx.currentTime - state.startedAt;
      state.pauseOffset = state.settings.loop ? p % dur : Math.min(p, dur);
    }
    stopPlayback();
  }
  function tickProgress() {
    cancelAnimationFrame(state.raf);
    const step = () => {
      if (!state.playing || !state.audioCtx) return;
      const dur = renderedDuration() || 1;
      let p = (state.audioCtx.currentTime - state.startedAt) / dur;
      if (state.settings.loop) p = p % 1; else p = Math.min(1, p);
      drawWave(p);
      state.raf = requestAnimationFrame(step);
    };
    state.raf = requestAnimationFrame(step);
  }
  function stopNode() {
    state.playToken++;
    if (state.sourceNode) {
      try { state.sourceNode.onended = null; state.sourceNode.stop(); } catch { /* already stopped */ }
      try { state.sourceNode.disconnect(); } catch { /* already disconnected */ }
      state.sourceNode = null;
    }
  }
  function stopPlayback(update) {
    stopNode(); state.playing = false; cancelAnimationFrame(state.raf);
    if (update !== false) { updateTransport(); drawWave(); }
  }
  $("playBtn").addEventListener("click", async () => {
    try {
      if (state.playing) { pausePlayback(); setStatus("Preview paused. Play resumes where you left off."); }
      else { await startPlayback(); setStatus("Playing processed preview" + (state.settings.loop ? " (looping)." : ".")); }
    } catch (err) { setStatus("Playback failed: " + err.message); }
  });
  $("stopBtn").addEventListener("click", () => { state.pauseOffset = 0; stopPlayback(); setStatus("Preview stopped."); });

  /* ---------- loading audio ---------- */
  function setSource(source, name) {
    if (state.closed) { /* page hidden/closing: never resurrect, but say so */
      setStatus("That audio finished loading after the page was hidden, so it was not loaded. Import it again.");
      return;
    }
    stopPlayback(false);
    state.source = { ...source, name: Core.sanitizeText(name, 160) || "Audio" };
    state.settings = { ...Core.DEFAULT_SETTINGS, loop: state.settings.loop,
      ringtoneCap: state.settings.ringtoneCap, start: 0, end: source.duration };
    state.dirty = false; state.pauseOffset = 0; state.renderError = "";
    if (!$("projectName").value) $("projectName").value = state.source.name.replace(/\.[a-z0-9]+$/i, "");
    syncControls(); render(); drawWave();
    setStatus("Loaded " + state.source.name + ". Drag the waveform or adjust the controls, then export.");
  }
  async function decodeArrayBuffer(arrayBuffer, name) {
    /* Refuse an over-long WAV from its header before decoding allocates
       the uncompressed audio. Other formats are checked right after
       decode, before any channel data is retained. */
    const wavSeconds = Core.estimateWavSeconds(arrayBuffer);
    if (wavSeconds !== null && wavSeconds > MAX_DECODED_SECONDS) {
      throw new Error("That audio is longer than 30 minutes. Decoded audio is " +
        "uncompressed in memory, so import a shorter section instead.");
    }
    const ctx = ensureContext();
    let decoded;
    /* No defensive copy: the caller hands over a fresh buffer it never
       reuses, and decodeAudioData detaches it. Copying a 120 MB import
       first would double its peak memory for nothing. */
    try { decoded = await ctx.decodeAudioData(arrayBuffer); }
    catch {
      throw new Error("This file's codec cannot be decoded on this device. Try WAV or MP3.");
    }
    if (decoded.duration > MAX_DECODED_SECONDS) {
      throw new Error("That audio is longer than 30 minutes. Decoded audio is " +
        "uncompressed in memory, so import a shorter section instead.");
    }
    /* Keep the decoded channel views directly instead of copying every
       sample again; the render pipeline always slices its own working
       copy, so source channels are never mutated. */
    const channels = [];
    for (let i = 0; i < Math.min(2, decoded.numberOfChannels); i++) {
      channels.push(decoded.getChannelData(i));
    }
    setSource({ channels, sampleRate: decoded.sampleRate, duration: decoded.duration }, name);
  }
  $("fileInput").addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    const proceed = async () => {
      if (file.size === 0) { setStatus("That file is empty."); return; }
      if (file.size > MAX_FILE_BYTES) { setStatus(Core.importSizeRefusal(file.size, true)); return; }
      if (file.size > MAX_COMPRESSED_FILE_BYTES) {
        /* Over 40 MB only WAV is accepted: its header bounds the decode,
           compressed audio expands unpredictably. Sniff the real header
           from a 12-byte slice, never the file name, before loading the
           whole file into memory. */
        let isWav = false;
        try { isWav = Core.isWavBytes(await file.slice(0, 12).arrayBuffer()); }
        catch {
          setStatus("That file is larger than 40 MB and could not be verified as WAV, so it was not imported.");
          return;
        }
        const refusal = Core.importSizeRefusal(file.size, isWav);
        if (refusal) { setStatus(refusal); return; }
      }
      setStatus("Decoding " + Core.sanitizeText(file.name, 80) + "...");
      try { await decodeArrayBuffer(await file.arrayBuffer(), file.name); }
      catch (err) { setStatus(err.message); }
    };
    if (state.dirty) confirmLoss(proceed); else proceed();
  });
  $("demoBtn").addEventListener("click", () => {
    const load = () => { const demo = Core.demoTone(44100); setSource(demo, "Demo tone"); };
    if (state.dirty) confirmLoss(load); else load();
  });
  $("clearBtn").addEventListener("click", () => {
    const clear = () => {
      stopPlayback(false); state.source = null; state.rendered = null; state.dirty = false;
      state.settings = { ...Core.DEFAULT_SETTINGS, end: 0 };
      syncControls(); updateTransport(); drawWave(); setStatus("Audio cleared.");
    };
    if (state.dirty) confirmLoss(clear); else clear();
  });
  $("selectAll").addEventListener("click", () => setSelection(0, state.source ? state.source.duration : 0));
  $("preset15").addEventListener("click", () => setSelection(0, 15));
  $("preset30").addEventListener("click", () => setSelection(0, 30));
  function setSelection(a, b) {
    if (!state.source) return;
    const sel = Core.clampSelection(a, b, state.source.duration);
    state.settings.start = sel.start; state.settings.end = sel.end; state.dirty = true;
    syncControls(); scheduleRender(); drawWave();
  }
  document.querySelectorAll("[data-eq]").forEach((btn) => btn.addEventListener("click", () => {
    const presets = { flat: [0,0,0], warm: [4,-1,-2], bright: [-2,1,5], voice: [-4,5,2] };
    const p = presets[btn.dataset.eq] || [0,0,0];
    [state.settings.eqLow, state.settings.eqMid, state.settings.eqHigh] = p;
    if (state.source) state.dirty = true;
    syncControls(); scheduleRender();
  }));

  /* ---------- recording with full stream cleanup ---------- */
  function stopRecordingTracks() {
    if (state.recordStream) {
      for (const track of state.recordStream.getTracks()) { try { track.stop(); } catch { /* noop */ } }
      state.recordStream = null;
    }
  }
  $("recordBtn").addEventListener("click", async () => {
    if (state.recordPending) return; /* permission prompt already open: no second stream */
    if (state.recording) { if (state.recorder && state.recorder.state !== "inactive") state.recorder.stop(); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === "undefined") {
      setStatus("Recording is not available here. It needs microphone permission in a secure context.");
      return;
    }
    const begin = async () => {
      state.recordPending = true; state.recordDiscard = false;
      try {
        state.recordStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (state.recordDiscard) { stopRecordingTracks(); return; }
        state.recordChunks = []; state.recordBytes = 0;
        const recorder = new MediaRecorder(state.recordStream);
        let settled = false; /* error is often followed by stop: handle once */
        state.recorder = recorder;
        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size) {
            state.recordChunks.push(e.data); state.recordBytes += e.data.size;
            if (state.recordBytes > MAX_RECORD_BYTES && recorder.state !== "inactive") recorder.stop();
          }
        };
        recorder.onerror = () => {
          if (settled) return; settled = true;
          clearTimeout(state.recordTimer);
          state.recording = false; state.recordChunks = []; state.recorder = null;
          $("recordBtn").classList.remove("recording");
          $("recordBtn").innerHTML = "&#9679; Record";
          stopRecordingTracks();
          setStatus("Recording failed and the microphone was released.");
        };
        recorder.onstop = async () => {
          if (settled) return; settled = true;
          clearTimeout(state.recordTimer);
          state.recording = false;
          $("recordBtn").classList.remove("recording");
          $("recordBtn").innerHTML = "&#9679; Record";
          stopRecordingTracks();
          const mime = recorder.mimeType || "audio/webm";
          const blob = new Blob(state.recordChunks, { type: mime });
          state.recordChunks = []; state.recorder = null;
          if (state.recordDiscard) return; /* app closing: never resurrect a context */
          if (!blob.size) { setStatus("Recording was empty."); return; }
          try { await decodeArrayBuffer(await blob.arrayBuffer(), "Recording"); }
          catch (err) { setStatus(err.message); }
        };
        recorder.start(1000);
        state.recording = true;
        clearTimeout(state.recordTimer);
        state.recordTimer = setTimeout(() => {
          if (recorder.state !== "inactive") recorder.stop();
          setStatus("Recording stopped at the 10-minute limit.");
        }, MAX_RECORD_SECONDS * 1000);
        $("recordBtn").classList.add("recording");
        $("recordBtn").textContent = "Stop recording";
        setStatus("Recording (up to 10 minutes)... choose Stop recording when finished.");
      } catch {
        stopRecordingTracks(); state.recorder = null; state.recording = false;
        setStatus("Microphone permission was denied or no microphone is available.");
      } finally { state.recordPending = false; }
    };
    if (state.dirty) confirmLoss(begin); else begin();
  });

  /* ---------- projects ---------- */
  function renderProjects() {
    $("undoDelete").hidden = !state.lastDeleted;
    const list = $("projectList");
    list.textContent = "";
    $("projectEmpty").hidden = state.projects.length > 0;
    for (const project of state.projects) {
      const row = document.createElement("div"); row.className = "project";
      const info = document.createElement("div");
      const title = document.createElement("strong"); title.textContent = project.name;
      const meta = document.createElement("span");
      meta.textContent = (project.sourceName || "Unknown source") + " - selection " +
        Core.formatTime(project.settings.start) + " to " + Core.formatTime(project.settings.end) +
        " - saved " + (project.savedAt > 0 ? new Date(project.savedAt).toLocaleString("en-US") : "date unknown");
      info.append(title, meta);
      const apply = document.createElement("button"); apply.type = "button"; apply.className = "primary";
      apply.textContent = "Apply settings";
      apply.addEventListener("click", () => {
        if (!state.source) { showView("studio"); setStatus("Import or record audio first, then apply the draft settings."); return; }
        const doApply = () => {
          state.settings = Core.sanitizeSettings(project.settings);
          const sel = Core.clampSelection(state.settings.start, state.settings.end, state.source.duration);
          state.settings.start = sel.start; state.settings.end = sel.end;
          $("projectName").value = project.name; state.dirty = false;
          syncControls(); render(); drawWave(); showView("studio");
          const mismatch = (project.sourceName && project.sourceName !== state.source.name) ||
            (project.duration > 0 && Math.abs(project.duration - state.source.duration) > 0.5);
          setStatus("Applied draft settings from " + project.name + "." + (mismatch
            ? " Note: that draft was made for " + (project.sourceName || "a different source") +
              " (" + Core.formatTime(project.duration) + "), not the current audio (" +
              Core.formatTime(state.source.duration) + "), so its selection was clamped to fit."
            : ""));
        };
        if (state.dirty) confirmLoss(doApply); else doApply();
      });
      const del = document.createElement("button"); del.type = "button"; del.className = "ghost danger-text";
      del.textContent = "Delete";
      del.addEventListener("click", () => {
        const next = freshProjects().filter((p) => p.id !== project.id);
        if (!persistProjects(next)) { renderProjects(); return; }
        state.lastDeleted = project;
        renderProjects();
        setStatus("Draft deleted: " + project.name + ". Undo is available above the list.");
      });
      row.append(info, apply, del);
      list.appendChild(row);
    }
  }
  $("undoDelete").addEventListener("click", () => {
    if (!state.lastDeleted) return;
    const base = freshProjects();
    if (base.some((p) => p.id === state.lastDeleted.id)) {
      state.projects = base; state.lastDeleted = null; renderProjects();
      setStatus("That draft was already restored in another tab."); return;
    }
    /* Explicit cap check BEFORE merging: sanitizeProjects caps at 60 by
       dropping the oldest entry, so restoring into a full list would
       silently evict a live draft. Refuse honestly instead. */
    if (base.length >= 60) {
      state.projects = base; renderProjects();
      setStatus("The draft list is full (60), so the deleted draft cannot be restored yet. Delete another draft first.");
      return;
    }
    const restored = Core.sanitizeProjects([state.lastDeleted, ...base]);
    if (!persistProjects(restored)) return;
    const name = state.lastDeleted.name;
    state.lastDeleted = null;
    renderProjects(); setStatus("Draft restored: " + name + ".");
  });
  $("saveProject").addEventListener("click", () => {
    if (!state.source) return;
    flushRender();
    const name = Core.sanitizeText($("projectName").value, 80) || "Untitled ringtone";
    const doSave = () => {
      const base = freshProjects();
      const project = Core.sanitizeProject({
        id: "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
        name, sourceName: state.source.name,
        duration: state.source.duration, sampleRate: state.source.sampleRate,
        channels: state.source.channels.length, savedAt: Date.now(), settings: state.settings
      });
      const droppedOldest = base.length >= 60 && !base.some((p) => p.name === name);
      const next = [project, ...base.filter((p) => p.name !== name)].slice(0, 60);
      if (persistProjects(next)) {
        state.dirty = false; state.lastDeleted = null;
        renderProjects(); setStatus("Project draft saved: " + name + "." +
          (droppedOldest ? " The oldest draft was removed to keep the 60-draft limit." : ""));
      }
    };
    if (freshProjects().some((p) => p.name === name)) {
      confirmAction("Replace draft?",
        "A draft named \"" + name + "\" already exists. Replace it with the current settings?",
        "Replace draft", doSave);
    } else doSave();
  });

  /* ---------- export ---------- */
  function exportWav() {
    flushRender();
    if (!state.source || state.renderError) { if (state.renderError) setStatus(state.renderError); return null; }
    if (!state.rendered) render();
    if (!state.rendered) return null;
    if (Core.wavExportBytes(state.rendered) > Core.MAX_EXPORT_BYTES) {
      setStatus("That export would be larger than 200 MB, so nothing was saved. " +
        "Shorten the selection, raise Speed, or turn the ringtone cap on.");
      return null;
    }
    let buffer;
    try { buffer = Core.encodeWav(state.rendered, state.source.sampleRate); }
    catch (err) { setStatus("Export failed: " + err.message); return null; }
    const name = Core.safeFilename($("projectName").value || state.source.name, "arjo-tune-ringtone");
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    /* Real platform save path: on Android a blob a[download] saves
       nothing, so success is shown only after the native share/save
       or browser download really completed. */
    Core.saveBinaryFile({ window, document, URL, Blob, setTimeout },
      name, "audio/wav", bytes).then((r) => {
      if (r.ok) {
        for (const id of ["exportBtn", "exportBtn2"]) { $(id).classList.remove("success-flash"); void $(id).offsetWidth; $(id).classList.add("success-flash"); }
        setStatus("Exported " + name + " (" + Core.formatTime(renderedDuration()) +
          ", lossless WAV). Move it to your ringtones folder or pick it in sound settings.");
      } else if (r.cancelled && r.unconfirmed)
        setStatus("Export was cancelled or could not be confirmed, so nothing was marked saved.");
      else if (r.cancelled) setStatus("Export cancelled. Nothing was saved.");
      else if (r.busy) setStatus("Finish the current export first.");
      else if (r.tooLarge || r.reason === "too-large")
        setStatus("That export is too large for the Android save dialog (about 52 MB maximum), so nothing was saved. " +
          "Shorten the selection, raise Speed, or turn the ringtone cap on.");
      else if (r.reason === "no-native-save")
        setStatus("Export is not available in this Android build, so nothing was saved. Update ARJO Tune and try again.");
      else setStatus("Export failed, so nothing was saved. Please try again.");
    });
    return buffer;
  }
  $("exportBtn").addEventListener("click", exportWav);
  $("exportBtn2").addEventListener("click", exportWav);

  /* ---------- navigation, back, confirm only on real loss ---------- */
  const titles = { studio: "Studio", projects: "Projects", guide: "Guide", pro: "Pro" };
  function showView(view, push) {
    if (!titles[view]) view = "studio";
    state.view = view;
    document.querySelectorAll(".view").forEach((el) => el.classList.toggle("active", el.id === "view-" + view));
    document.querySelectorAll("#menu button").forEach((el) => el.classList.toggle("active", el.dataset.view === view));
    $("viewTitle").textContent = titles[view];
    if (push !== false && state.history[state.history.length - 1] !== view) state.history.push(view);
    if (view === "projects") renderProjects();
  }
  document.querySelectorAll("#menu button").forEach((btn) =>
    btn.addEventListener("click", () => showView(btn.dataset.view)));
  $("backBtn").addEventListener("click", () => {
    if (state.history.length > 1) { state.history.pop(); showView(state.history[state.history.length - 1], false); }
    else showView("studio", false);
  });
  let confirmReturnFocus = null;
  function confirmAction(title, text, yesLabel, action) {
    if (!$("confirmBackdrop").hidden) {
      /* Never overwrite the pending action of an open dialog; queue this
         confirmation and show it after the current one closes. */
      state.confirmQueue.push({ title, text, yesLabel, action });
      return;
    }
    confirmReturnFocus = document.activeElement;
    state.pendingAction = action;
    $("confirmTitle").textContent = title;
    $("confirmText").textContent = text;
    $("confirmYes").textContent = yesLabel;
    $("confirmBackdrop").hidden = false;
    $("confirmNo").focus();
  }
  function confirmLoss(action) {
    confirmAction("Unsaved changes",
      "Your current edit settings have not been saved as a project draft. Continue and lose them?",
      "Continue", action);
  }
  function closeConfirm(run) {
    $("confirmBackdrop").hidden = true;
    if (confirmReturnFocus && confirmReturnFocus.focus) confirmReturnFocus.focus();
    confirmReturnFocus = null;
    const action = state.pendingAction; state.pendingAction = null;
    if (run && action) action();
    const next = state.confirmQueue.shift();
    if (next) confirmAction(next.title, next.text, next.yesLabel, next.action);
  }
  $("confirmYes").addEventListener("click", () => closeConfirm(true));
  $("confirmNo").addEventListener("click", () => closeConfirm(false));
  $("confirmBackdrop").addEventListener("click", (e) => { if (e.target === e.currentTarget) closeConfirm(false); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Tab" && !$("confirmBackdrop").hidden) {
      /* Focus trap: keep Tab inside the confirm dialog. */
      e.preventDefault();
      (document.activeElement === $("confirmYes") ? $("confirmNo") : $("confirmYes")).focus();
    }
    else if (e.key === "Escape" && !$("confirmBackdrop").hidden) closeConfirm(false);
    else if (e.key === " " && state.source && !/INPUT|TEXTAREA|BUTTON/.test(document.activeElement.tagName)) {
      e.preventDefault(); $("playBtn").click();
    }
  });
  window.addEventListener("beforeunload", (e) => {
    /* Prompt only here: cleaning up before the user decides would kill
       recording/playback even when they choose to stay. */
    if (state.dirty || state.recording || state.recordPending) { e.preventDefault(); e.returnValue = ""; }
  });
  window.addEventListener("pagehide", cleanup);
  window.addEventListener("pageshow", () => {
    /* Clear the closed flag on every pageshow, not only back/forward
       cache restores: a pagehide without a persisted restore must not
       leave imports silently refusing to load. */
    state.closed = false; state.recordDiscard = false;
    if (waveObserver) waveObserver.observe(wave);
    measureWave(); drawWave(); updateTransport();
  });
  /* Another tab saved/deleted a draft or changed the license: reflect it
     here instead of showing (and later overwriting) stale state. */
  window.addEventListener("storage", (e) => {
    if (e.key === LS_PROJECTS) { state.projects = loadProjects(); renderProjects(); }
    else if (e.key === LS_LICENSE) refreshPro();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && state.recording && state.recorder && state.recorder.state !== "inactive") {
      state.recorder.stop();
    }
  });
  function cleanup() {
    state.closed = true;
    stopPlayback(false);
    if (waveObserver) waveObserver.disconnect();
    state.recordDiscard = true;
    clearTimeout(state.renderTimer);
    clearTimeout(state.recordTimer);
    if (state.recorder && state.recorder.state !== "inactive") { try { state.recorder.stop(); } catch { /* noop */ } }
    stopRecordingTracks();
    if (state.audioCtx && state.audioCtx.state !== "closed") {
      const ctx = state.audioCtx; state.audioCtx = null;
      ctx.close().catch(() => {});
    }
  }

  /* ---------- guide (text-safe DOM construction) ---------- */
  (function buildGuide() {
    const host = $("guideContent");
    for (const [heading, paragraphs] of window.ARJOTuneGuide || []) {
      const h = document.createElement(heading.startsWith("ARJO") ? "h2" : "h3");
      h.textContent = heading; host.appendChild(h);
      for (const text of paragraphs) {
        const p = document.createElement("p"); p.textContent = text; host.appendChild(p);
      }
    }
  })();

  /* ---------- Pro entitlement ---------- */
  function refreshPro() {
    let key = "";
    try { key = localStorage.getItem(LS_LICENSE) || ""; } catch { key = ""; }
    state.pro = Core.validateLicenseKey(key);
    $("proBadge").textContent = state.pro ? "Pro edition" : "Free edition";
    $("licenseStatus").textContent = state.pro
      ? "Pro is active on this device. Thank you for supporting A.R.J."
      : "Free edition active. Every editing feature above is included; Pro is a supporter upgrade.";
  }
  $("activateBtn").addEventListener("click", () => {
    const key = $("licenseKey").value.trim().toUpperCase();
    if (!Core.validateLicenseKey(key)) {
      $("licenseStatus").textContent = "That key is not valid. Check the format ARJO-XXXX-XXXX-XXXX.";
      return;
    }
    try { localStorage.setItem(LS_LICENSE, key); }
    catch {
      $("licenseStatus").textContent = "Storage is full or unavailable, so Pro could not be saved on this device.";
      return;
    }
    $("licenseKey").value = "";
    refreshPro();
  });
  $("deactivateBtn").addEventListener("click", () => {
    try { localStorage.removeItem(LS_LICENSE); }
    catch { $("licenseStatus").textContent = "Storage is unavailable, so the license could not be removed."; return; }
    refreshPro();
  });

  /* Android hardware back: close a dialog, step back through views, then exit. */
  try {
    const capApp = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
    if (capApp && capApp.addListener) {
      /* One canonical back handler: Capacitor Back delegates to the
         same __arjBack the manual WebView shell calls, so the two
         paths can never diverge or double-handle. */
      capApp.addListener("backButton", () => { window.__arjBack(); });
    }
  } catch { /* native bridge unavailable; in-app Back still works */ }

  /* ---------- init ---------- */
  syncControls(); updateTransport(); drawWave(); renderProjects(); refreshPro(); showView("studio", false);
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
  /* Test hooks: expose pure state, never secrets. */
  window.__ARJO_TUNE__ = { state, Core, render, exportWav, showView, cleanup,
    loadDemo: () => $("demoBtn").click() };

/* ---- Back law (2026-12-17) by A.R.J ----
   Internal Back is immediate unless unsaved data or a running operation
   would be lost. Back on the root screen (Android) and closing the desktop
   window ask Stay/Exit first. The Android shell calls __arjBack(); the
   desktop shell calls __arjRequestExit() and closes only if it resolves
   true. */
(function () {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  var NAME = "ARJO Tune", RED_DOMINANT = true;
  var open = false, settle = null, backdropEl = null, lastFocus = null;

  function warning() { try { return (state.recording || state.recordPending ? "Recording is in progress. Exiting will stop it and the recording will be lost." : state.dirty ? "Your current edit settings have not been saved as a project draft and will be lost if you exit." : null) || null; } catch (e) { return null; } }
  function flush() { try { cleanup(); } catch (e) { /* best effort before exit */ } }
  function closeDialog(result) {
    if (!open) return;
    open = false;
    if (backdropEl) { backdropEl.remove(); backdropEl = null; }
    if (lastFocus && lastFocus.focus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
    var s = settle; settle = null;
    if (s) s(result);
  }
  function exitNow() {
    flush();
    closeDialog(true);
    try {
      if (window.ArjNative && window.ArjNative.exitApp) { window.ArjNative.exitApp(); return; }
      var cap = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
      if (cap && cap.exitApp) { cap.exitApp(); return; }
    } catch (e) { /* desktop shell closes via the resolved promise */ }
  }
  function showDialog(title, body, stayLabel, exitLabel, onExit) {
    if (open) return Promise.resolve(false);
    open = true;
    lastFocus = document.activeElement;
    return new Promise(function (resolve) {
      settle = resolve;
      var gold = "#f5c542", red = "#e8102e";
      backdropEl = document.createElement("div");
      backdropEl.setAttribute("role", "alertdialog");
      backdropEl.setAttribute("aria-modal", "true");
      backdropEl.setAttribute("aria-label", title);
      backdropEl.style.cssText = "position:fixed;inset:0;z-index:2147483000;display:flex;" +
        "align-items:center;justify-content:center;padding:20px;box-sizing:border-box;" +
        "background:rgba(0,0,0,.66);backdrop-filter:blur(3px)";
      var panel = document.createElement("div");
      panel.style.cssText = "max-width:420px;width:100%;box-sizing:border-box;border-radius:18px;" +
        "padding:24px;color:#fff;font:inherit;border:1px solid " + gold + ";" +
        "box-shadow:0 24px 60px rgba(0,0,0,.65),inset 0 1px 0 rgba(255,255,255,.25);" +
        "background:" + (RED_DOMINANT
          ? "linear-gradient(150deg,#5c0a12 0%,#a30d20 34%,#160507 72%,#0b0b0f 100%)"
          : "linear-gradient(150deg,#26262e 0%,#0b0b0f 55%,#1a0508 100%)");
      var h = document.createElement("h2");
      h.textContent = title;
      h.style.cssText = "margin:0 0 10px;font-size:1.35rem;line-height:1.25;color:" + gold;
      var p = document.createElement("p");
      p.textContent = body;
      p.style.cssText = "margin:0 0 20px;line-height:1.55;font-size:1rem";
      var row = document.createElement("div");
      row.style.cssText = "display:flex;gap:12px;flex-wrap:wrap;justify-content:flex-end";
      function button(label, primary) {
        var b = document.createElement("button");
        b.type = "button"; b.textContent = label;
        b.style.cssText = "min-height:48px;padding:12px 26px;border-radius:999px;cursor:pointer;" +
          "font:inherit;font-weight:700;font-size:1rem;" +
          (primary
            ? "border:1px solid " + gold + ";color:#fff;background:linear-gradient(180deg,#ff3350," + red + " 55%,#8f0a1d);box-shadow:0 8px 22px rgba(232,16,46,.45),inset 0 1px 0 rgba(255,255,255,.5)"
            : "border:1px solid " + gold + ";color:" + gold + ";background:linear-gradient(180deg,#2c2c34,#0b0b0f);box-shadow:inset 0 1px 0 rgba(255,255,255,.25)");
        return b;
      }
      var stay = button(stayLabel, false), exit = button(exitLabel, true);
      stay.addEventListener("click", function () { closeDialog(false); });
      exit.addEventListener("click", function () { onExit(); });
      backdropEl.addEventListener("mousedown", function (e) { if (e.target === backdropEl) closeDialog(false); });
      backdropEl.addEventListener("keydown", function (e) {
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeDialog(false); }
        if (e.key === "Tab") {
          e.preventDefault();
          (document.activeElement === stay ? exit : stay).focus();
        }
      });
      row.appendChild(stay); row.appendChild(exit);
      panel.appendChild(h); panel.appendChild(p); panel.appendChild(row);
      backdropEl.appendChild(panel);
      document.body.appendChild(backdropEl);
      stay.focus();
    });
  }
  function showExit() {
    var w = warning();
    return showDialog("Exit " + NAME + "?",
      w ? w + " Exit anyway, or stay?" : "You are on the main screen. Exit " + NAME + ", or stay?",
      "Stay", "Exit", exitNow);
  }
  window.__arjRequestExit = function () { return showExit(); };
  window.__arjBack = function () {
    if (open) { closeDialog(false); return true; }
    if (!$("confirmBackdrop").hidden) { closeConfirm(false); return true; }
    if (state.history.length > 1) { state.history.pop(); showView(state.history[state.history.length - 1], false); return true; }
    if (state.view !== "studio") { showView("studio", false); return true; }
    showExit();
    return true;
  };
})();

})();
