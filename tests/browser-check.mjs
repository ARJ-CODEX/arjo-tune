/* Chromium interaction check via CDP. Copyright (c) A.R.J. */
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CHROME = process.env.CHROME || path.join(process.env.HOME, ".cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell");
const MIME = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon" };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split("?")[0]);
  const file = path.join(root, url === "/" ? "index.html" : url);
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const chrome = spawn(CHROME, ["--headless", "--disable-gpu", "--no-sandbox", "--autoplay-policy=no-user-gesture-required",
  "--remote-debugging-port=0", "--user-data-dir=/tmp/arjo-tune-chrome", "about:blank"], { stdio: ["ignore", "pipe", "pipe"] });
let wsUrl = null;
await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error("Chrome DevTools timeout")), 20000);
  chrome.stderr.on("data", (d) => { const m = String(d).match(/DevTools listening on (ws:\/\/\S+)/); if (m) { wsUrl = m[1]; clearTimeout(timer); resolve(); } });
});
const httpPort = new URL(wsUrl).port;
const targets = await (await fetch(`http://127.0.0.1:${httpPort}/json/new?http://127.0.0.1:${port}/`, { method: "PUT" })).json();
const ws = new WebSocket(targets.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let id = 0; const pending = new Map(); const consoleErrors = [];
ws.addEventListener("message", (e) => {
  const msg = JSON.parse(e.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error")
    consoleErrors.push(msg.params.args.map((a) => a.value || a.description || "").join(" "));
  if (msg.method === "Runtime.exceptionThrown")
    consoleErrors.push("EXCEPTION: " + (msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text));
});
const send = (method, params = {}) => new Promise((resolve) => { const mid = ++id; pending.set(mid, resolve); ws.send(JSON.stringify({ id: mid, method, params })); });
const evalJs = async (expr) => {
  const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600));
  return r.result.result.value;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function shot(name) {
  const r = await send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(root, "docs", name), Buffer.from(r.result.data, "base64"));
}
const checks = [];
const check = (name, cond) => { checks.push([name, !!cond]); if (!cond) console.error("FAIL:", name); };
try {
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: `http://127.0.0.1:${port}/` });
  await wait(1300);
  check("studio renders with import/record/demo", await evalJs(`['Import audio','Record','Load demo tone'].every(t=>document.body.textContent.includes(t))`));
  check("no horizontal overflow desktop", await evalJs(`document.documentElement.scrollWidth <= innerWidth + 1`));
  check("manifest + icon linked", await evalJs(`!!document.querySelector('link[rel="manifest"]') && !!document.querySelector('link[rel="icon"][href="icon.svg"]')`));
  await evalJs(`localStorage.clear()`);
  await evalJs(`document.getElementById('demoBtn').click()`);
  await wait(500);
  check("demo tone loads and enables export", await evalJs(`!document.getElementById('exportBtn').disabled && document.getElementById('sourceMeta').textContent.includes('Demo tone')`));
  check("waveform empty state hidden", await evalJs(`document.getElementById('waveEmpty').hidden === true`));
  await shot("screenshot-desktop.png");
  // Selection precision
  await evalJs(`(()=>{const s=document.getElementById('start');s.value='1.25';s.dispatchEvent(new Event('change',{bubbles:true}));
    const e=document.getElementById('end');e.value='4.75';e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await wait(400);
  check("numeric selection applied", await evalJs(`Math.abs(window.__ARJO_TUNE__.state.settings.start-1.25)<0.001 && Math.abs(window.__ARJO_TUNE__.state.settings.end-4.75)<0.001`));
  check("dirty after edit", await evalJs(`window.__ARJO_TUNE__.state.dirty === true`));
  // Effects render + export bytes
  await evalJs(`(()=>{for(const [id,v] of [['echo','0.5'],['reverb','0.5'],['eqLow','6'],['speed','1.25']]){
    const el=document.getElementById(id);el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));}})()`);
  await wait(600);
  check("rendered buffer bounded and finite", await evalJs(`(()=>{const r=window.__ARJO_TUNE__.state.rendered;return r && r[0].length>0 && r[0].every(Number.isFinite);})()`));
  check("export WAV header valid", await evalJs(`(()=>{const b=window.__ARJO_TUNE__.exportWav();
    const h=window.__ARJO_TUNE__.Core.parseWavHeader(b);return h && h.channels===2 && h.bitsPerSample===16 && h.sampleRate===44100;})()`));
  // Playback lifecycle
  await evalJs(`document.getElementById('playBtn').click()`);
  await wait(700);
  check("preview plays", await evalJs(`window.__ARJO_TUNE__.state.playing === true`));
  await evalJs(`document.getElementById('stopBtn').click()`);
  await wait(200);
  check("preview stops, node released", await evalJs(`window.__ARJO_TUNE__.state.playing === false && window.__ARJO_TUNE__.state.sourceNode === null`));
  // Save draft with hostile name (XSS)
  await evalJs(`(()=>{document.getElementById('projectName').value='<img src=x onerror=alert(1)>';document.getElementById('saveProject').click();})()`);
  await wait(300);
  check("draft saved, dirty cleared", await evalJs(`window.__ARJO_TUNE__.state.dirty === false && window.__ARJO_TUNE__.state.projects.length === 1`));
  await evalJs(`document.querySelector('[data-view="projects"]').click()`);
  await wait(300);
  check("hostile draft name rendered as text", await evalJs(`!document.querySelector('#projectList img') && document.getElementById('projectList').textContent.includes('<img')`));
  // Clean screenshot: replace hostile test draft with a normal one
  await evalJs(`window.__ARJO_TUNE__.showView('studio')`);
  await evalJs(`(()=>{window.__ARJO_TUNE__.state.projects=[];document.getElementById('projectName').value='Morning ringtone';document.getElementById('saveProject').click();})()`);
  await evalJs(`document.querySelector('[data-view="projects"]').click()`);
  await wait(300);
  await shot("screenshot-projects.png");
  await evalJs(`document.getElementById('backBtn').click()`);
  await wait(300);
  check("back returns to studio", await evalJs(`document.getElementById('viewTitle').textContent === 'Studio'`));
  // Unsaved confirm only on loss + Escape
  await evalJs(`(()=>{const el=document.getElementById('fadeIn');el.value='1.5';el.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await wait(300);
  await evalJs(`document.getElementById('clearBtn').click()`);
  await wait(200);
  check("unsaved confirm appears on loss", await evalJs(`document.getElementById('confirmBackdrop').hidden === false`));
  await evalJs(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await wait(200);
  check("escape closes confirm, audio kept", await evalJs(`document.getElementById('confirmBackdrop').hidden === true && !!window.__ARJO_TUNE__.state.source`));
  // Guide + Pro
  await evalJs(`document.querySelector('[data-view="guide"]').click()`);
  await wait(300);
  check("guide complete", await evalJs(`document.getElementById('guideContent').textContent.includes('Troubleshooting') && document.getElementById('guideContent').textContent.includes('MP3 export is not offered')`));
  await shot("screenshot-guide.png");
  await evalJs(`document.querySelector('[data-view="pro"]').click()`);
  await wait(300);
  check("pro honest, no fake checkout", await evalJs(`document.body.textContent.includes('No fake checkout') && document.body.textContent.includes('github.com/ARJ-CODEX')`));
  await evalJs(`(()=>{document.getElementById('licenseKey').value='ARJO-AAAA-AAAA-AAAA';document.getElementById('activateBtn').click();})()`);
  await wait(200);
  check("bad license rejected", await evalJs(`document.getElementById('licenseStatus').textContent.includes('not valid')`));
  await evalJs(`(()=>{document.getElementById('licenseKey').value=window.__ARJO_TUNE__.Core.makeLicenseKey('TUNE','2026');document.getElementById('activateBtn').click();})()`);
  await wait(200);
  check("valid license activates pro", await evalJs(`window.__ARJO_TUNE__.state.pro === true`));
  await shot("screenshot-pro.png");
  check("service worker registered", await evalJs(`navigator.serviceWorker.getRegistration().then(r=>!!r)`));
  // Mobile + reduced motion
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await evalJs(`window.__ARJO_TUNE__.showView('studio')`);
  await evalJs(`document.getElementById('status').textContent='Loop preview is on. Export when it sounds right.'`);
  await wait(600);
  check("no horizontal overflow mobile", await evalJs(`document.documentElement.scrollWidth <= innerWidth + 1`));
  check("mobile menu visible", await evalJs(`document.querySelectorAll('#menu button').length === 4`));
  await shot("screenshot-mobile.png");
  // Cleanup: no zombie context/streams
  await evalJs(`window.__ARJO_TUNE__.cleanup()`);
  await wait(300);
  check("cleanup closes audio context", await evalJs(`window.__ARJO_TUNE__.state.audioCtx === null && window.__ARJO_TUNE__.state.recordStream === null`));
  check("no console errors", consoleErrors.length === 0);
  if (consoleErrors.length) console.error(consoleErrors.join("\n"));
} finally {
  const failed = checks.filter(([, ok]) => !ok);
  console.log(`browser checks: ${checks.length - failed.length}/${checks.length} passed`);
  try { ws.close(); } catch {}
  chrome.kill("SIGKILL"); server.close();
  if (failed.length) process.exit(1);
}
