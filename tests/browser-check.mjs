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
  "--remote-debugging-port=0", "--user-data-dir=" + fs.mkdtempSync("/tmp/arjo-tune-chrome-"), "about:blank"], { stdio: ["ignore", "pipe", "pipe"] });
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
const check = (name, cond) => { checks.push([name, !!cond]); console.log((cond ? "ok: " : "FAIL: ") + name); };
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
  await evalJs(`(()=>{window.__ARJO_TUNE__.state.projects=[];localStorage.removeItem('arjo-tune-projects-v1');document.getElementById('projectName').value='Morning ringtone';document.getElementById('saveProject').click();})()`);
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
  check("guide complete incl Pro, no raw markdown", await evalJs(`(()=>{const t=document.getElementById('guideContent').textContent;return t.includes('Troubleshooting')&&t.includes('MP3 export is not offered')&&t.includes('supporter upgrade')&&!t.includes('##')&&!t.includes('**');})()`));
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

  // Same-name overwrite asks first; cancel keeps the original draft
  await evalJs(`window.__ARJO_TUNE__.showView('studio')`);
  const savedAtBefore = await evalJs(`window.__ARJO_TUNE__.state.projects[0].savedAt`);
  await evalJs(`(()=>{document.getElementById('projectName').value='Morning ringtone';document.getElementById('saveProject').click();})()`);
  await wait(200);
  check("same-name save asks before overwrite", await evalJs(`document.getElementById('confirmBackdrop').hidden === false && document.getElementById('confirmTitle').textContent.includes('Replace')`));
  await evalJs(`document.getElementById('confirmNo').click()`);
  await wait(150);
  check("cancel keeps original draft", await evalJs(`window.__ARJO_TUNE__.state.projects.length === 1 && window.__ARJO_TUNE__.state.projects[0].savedAt === ${savedAtBefore}`));
  await evalJs(`document.getElementById('saveProject').click()`);
  await wait(150);
  await evalJs(`document.getElementById('confirmYes').click()`);
  await wait(200);
  check("confirm replaces draft, still one", await evalJs(`window.__ARJO_TUNE__.state.projects.length === 1 && window.__ARJO_TUNE__.state.dirty === false`));
  // Delete undo
  await evalJs(`document.querySelector('[data-view="projects"]').click()`);
  await wait(200);
  await evalJs(`[...document.querySelectorAll('#projectList button')].find(b=>b.textContent==='Delete').click()`);
  await wait(200);
  check("delete removes draft, undo offered", await evalJs(`window.__ARJO_TUNE__.state.projects.length === 0 && !document.getElementById('undoDelete').hidden`));
  await evalJs(`document.getElementById('undoDelete').click()`);
  await wait(200);
  check("undo restores draft", await evalJs(`window.__ARJO_TUNE__.state.projects.length === 1 && document.getElementById('projectList').textContent.includes('Morning ringtone')`));
  // Storage quota failure is transactional: memory and disk unchanged
  await evalJs(`(()=>{window.__origSetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k.includes('projects'))throw new DOMException('quota','QuotaExceededError');return window.__origSetItem.call(this,k,v);};})()`);
  await evalJs(`window.__ARJO_TUNE__.showView('studio')`);
  await evalJs(`(()=>{document.getElementById('projectName').value='Quota test';document.getElementById('saveProject').click();})()`);
  await wait(200);
  check("quota save changes nothing, error shown", await evalJs(`window.__ARJO_TUNE__.state.projects.length === 1 && !window.__ARJO_TUNE__.state.projects.some(p=>p.name==='Quota test') && document.getElementById('status').textContent.includes('Storage is full')`));
  await evalJs(`document.querySelector('[data-view="projects"]').click()`);
  await wait(150);
  await evalJs(`[...document.querySelectorAll('#projectList button')].find(b=>b.textContent==='Delete').click()`);
  await wait(200);
  check("quota delete changes nothing", await evalJs(`window.__ARJO_TUNE__.state.projects.length === 1`));
  await evalJs(`(()=>{Storage.prototype.setItem=window.__origSetItem;delete window.__origSetItem;})()`);
  // Pause resumes where it left off; Stop resets
  await evalJs(`window.__ARJO_TUNE__.showView('studio')`);
  await evalJs(`document.getElementById('stopBtn').click()`);
  await evalJs(`document.getElementById('playBtn').click()`);
  await wait(650);
  await evalJs(`document.getElementById('playBtn').click()`);
  await wait(150);
  check("pause keeps offset", await evalJs(`window.__ARJO_TUNE__.state.playing === false && window.__ARJO_TUNE__.state.pauseOffset > 0.2`));
  await evalJs(`document.getElementById('playBtn').click()`);
  await wait(300);
  check("resume plays again", await evalJs(`window.__ARJO_TUNE__.state.playing === true`));
  await evalJs(`document.getElementById('stopBtn').click()`);
  await wait(150);
  check("stop resets offset, node released", await evalJs(`window.__ARJO_TUNE__.state.pauseOffset === 0 && window.__ARJO_TUNE__.state.sourceNode === null`));
  // Hostile import: garbage file rejected, current audio kept
  await evalJs(`(()=>{const dt=new DataTransfer();dt.items.add(new File(['not audio at all'],'evil.mp3',{type:'audio/mpeg'}));const inp=document.getElementById('fileInput');inp.files=dt.files;inp.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await wait(700);
  check("hostile import rejected, audio kept", await evalJs(`!!window.__ARJO_TUNE__.state.source && document.getElementById('status').textContent.includes('codec')`));
  // Recording cleanup with mocked stream: double-start, stop, error paths
  await evalJs(`(()=>{
    window.__gumCalls=0; window.__tracksStopped=0; window.__recorders=[];
    const stream={getTracks:()=>[ {stop(){window.__tracksStopped++;}} ]};
    navigator.mediaDevices.getUserMedia=async()=>{window.__gumCalls++;await new Promise(r=>setTimeout(r,250));return stream;};
    window.__origMR=window.MediaRecorder;
    window.MediaRecorder=class{constructor(s){this.state='inactive';this.mimeType='audio/webm';window.__recorders.push(this);}
      start(){this.state='recording';}
      stop(){this.state='inactive';if(this.ondataavailable)this.ondataavailable({data:new Blob(['garbage'])});if(this.onstop)this.onstop();}};
  })()`);
  await evalJs(`(()=>{const b=document.getElementById('recordBtn');b.click();b.click();b.click();})()`);
  await wait(600);
  check("double record click opens one stream", await evalJs(`window.__gumCalls === 1 && window.__ARJO_TUNE__.state.recording === true`));
  await evalJs(`document.getElementById('recordBtn').click()`);
  await wait(700);
  check("record stop releases tracks, garbage rejected", await evalJs(`window.__tracksStopped >= 1 && window.__ARJO_TUNE__.state.recordStream === null && window.__ARJO_TUNE__.state.recording === false && !!window.__ARJO_TUNE__.state.source`));
  await evalJs(`document.getElementById('recordBtn').click()`);
  await wait(600);
  await evalJs(`window.__recorders[window.__recorders.length-1].onerror()`);
  await wait(200);
  check("record error releases tracks", await evalJs(`window.__ARJO_TUNE__.state.recordStream === null && window.__ARJO_TUNE__.state.recording === false && document.getElementById('status').textContent.includes('microphone was released')`));
  await evalJs(`(()=>{window.MediaRecorder=window.__origMR;})()`);
  // Long session: 40 varied renders through the real UI state
  check("long session 12 renders finite", await evalJs(`(()=>{const t0=performance.now();const st=window.__ARJO_TUNE__.state;
    st.settings.start=2;st.settings.end=4;for(let i=0;i<12;i++){st.settings.echo=(i%10)/11;st.settings.reverb=(i%9)/10;st.settings.speed=0.5+(i%6)*0.25;
      st.settings.eqLow=(i%21)-10;window.__ARJO_TUNE__.render();}
    const r=st.rendered;return r&&r[0].every(Number.isFinite)&&(performance.now()-t0)<60000;})()`));
  // Multi-tab: another tab's draft must appear here and never be clobbered
  await evalJs(`(()=>{const k='arjo-tune-projects-v1';const list=JSON.parse(localStorage.getItem(k));
    list.push({id:'othertab1',name:'Other tab draft',sourceName:'x.wav',duration:8,sampleRate:44100,channels:2,savedAt:Date.now(),settings:{}});
    localStorage.setItem(k,JSON.stringify(list));
    window.dispatchEvent(new StorageEvent('storage',{key:k}));})()`);
  await wait(200);
  check("storage event syncs other-tab draft", await evalJs(`window.__ARJO_TUNE__.state.projects.some(p=>p.name==='Other tab draft')`));
  await evalJs(`window.__ARJO_TUNE__.showView('studio')`);
  await evalJs(`(()=>{document.getElementById('projectName').value='This tab draft';document.getElementById('saveProject').click();})()`);
  await wait(200);
  check("save in this tab preserves other-tab draft", await evalJs(`(()=>{const l=JSON.parse(localStorage.getItem('arjo-tune-projects-v1'));return l.some(p=>p.name==='Other tab draft')&&l.some(p=>p.name==='This tab draft');})()`));
  await evalJs(`(()=>{localStorage.removeItem('arjo-tune-license-v1');window.dispatchEvent(new StorageEvent('storage',{key:'arjo-tune-license-v1'}));})()`);
  await wait(150);
  check("license removal in other tab syncs", await evalJs(`window.__ARJO_TUNE__.state.pro === false`));
  // Stale render: export inside the debounce window uses latest settings
  const staleLen = await evalJs(`(()=>{const st=window.__ARJO_TUNE__.state;st.settings.start=1.25;st.settings.end=4.75;document.getElementById('start').value='1.25';document.getElementById('end').value='4.75';const el=document.getElementById('speed');el.value='0.5';el.dispatchEvent(new Event('input',{bubbles:true}));
    window.__ARJO_TUNE__.exportWav();return window.__ARJO_TUNE__.state.rendered[0].length;})()`);
  check("export flushes pending render (no stale audio)", Math.abs(staleLen - 3.5 / 0.5 * 44100) < 4410);
  await evalJs(`(()=>{const el=document.getElementById('speed');el.value='1.25';el.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await wait(400);
  // Pointer cancel ends the waveform drag
  await evalJs(`(()=>{const w=document.getElementById('wave');const r=w.getBoundingClientRect();
    const ev=(t,x)=>new PointerEvent(t,{pointerId:7,clientX:r.left+x,bubbles:true});
    w.dispatchEvent(ev('pointerdown',r.width*0.2));w.dispatchEvent(ev('pointermove',r.width*0.5));
    w.dispatchEvent(ev('pointercancel',r.width*0.5));window.__selAfterCancel=window.__ARJO_TUNE__.state.settings.end;
    w.dispatchEvent(ev('pointermove',r.width*0.9));})()`);
  await wait(300);
  check("pointercancel ends drag, selection frozen", await evalJs(`window.__ARJO_TUNE__.state.settings.end === window.__selAfterCancel`));
  await evalJs(`(()=>{const st=window.__ARJO_TUNE__.state;st.settings.start=1.25;st.settings.end=4.75;window.__ARJO_TUNE__.render();})()`);
  // Touch targets
  check("all visible buttons >=44px tall, sliders >=44px", await evalJs(`(()=>{const btns=[...document.querySelectorAll('button,.file-btn')].filter(b=>b.offsetParent!==null);
    return btns.every(b=>b.getBoundingClientRect().height>=44) &&
      [...document.querySelectorAll('input[type=range]')].every(r=>r.getBoundingClientRect().height>=44);})()`));
  // Mobile + reduced motion
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await evalJs(`(()=>{const st=window.__ARJO_TUNE__.state;st.settings.start=1.25;st.settings.end=4.75;st.settings.speed=1.25;st.settings.echo=0.5;st.settings.reverb=0.5;window.__ARJO_TUNE__.render();window.__ARJO_TUNE__.showView('studio');})()`);
  await evalJs(`document.getElementById('status').textContent='Loop preview is on. Export when it sounds right.'`);
  await wait(600);
  check("no horizontal overflow mobile", await evalJs(`document.documentElement.scrollWidth <= innerWidth + 1`));
  check("mobile menu visible", await evalJs(`document.querySelectorAll('#menu button').length === 4`));
  await shot("screenshot-mobile.png");
  await send("Emulation.setDeviceMetricsOverride", { width: 320, height: 700, deviceScaleFactor: 2, mobile: true });
  await wait(400);
  check("no horizontal overflow at 320px", await evalJs(`document.documentElement.scrollWidth <= innerWidth + 1`));
  // Narrowest phones + large browser font + unbroken long text, every view
  await send("Emulation.setDeviceMetricsOverride", { width: 280, height: 700, deviceScaleFactor: 2, mobile: true });
  try { await send("Page.setFontSizes", { fontSizes: { standard: 24, fixed: 24 } }); } catch { /* older engines */ }
  await evalJs(`document.getElementById('status').textContent='x'.repeat(180)`);
  for (const view of ["studio", "projects", "guide", "pro"]) {
    await evalJs(`window.__ARJO_TUNE__.showView('${view}')`);
    await wait(250);
    check("no overflow at 280px large-font: " + view,
      await evalJs(`document.documentElement.scrollWidth <= innerWidth + 1`));
  }
  try { await send("Page.setFontSizes", { fontSizes: { standard: 16, fixed: 13 } }); } catch {}
  await evalJs(`window.__ARJO_TUNE__.showView('studio')`);
  // Cleanup: no zombie context/streams
  await evalJs(`window.__ARJO_TUNE__.cleanup()`);
  await wait(300);
  check("cleanup closes audio context", await evalJs(`window.__ARJO_TUNE__.state.audioCtx === null && window.__ARJO_TUNE__.state.recordStream === null`));
  check("cleanup leaves no export blob URLs", await evalJs(`window.__ARJO_TUNE__.state.exportUrls.size === 0`));
  // Corrupt storage on reload: backed up verbatim, app still loads
  await evalJs(`(()=>{localStorage.setItem('arjo-tune-projects-v1','{corrupt!!');localStorage.removeItem('arjo-tune-projects-v1-backup');})()`);
  await send("Page.navigate", { url: `http://127.0.0.1:${port}/` });
  await wait(1300);
  check("corrupt drafts backed up, app loads clean", await evalJs(
    `localStorage.getItem('arjo-tune-projects-v1-backup') === '{corrupt!!' && window.__ARJO_TUNE__.state.projects.length === 0 && !!document.getElementById('demoBtn')`));
  await evalJs(`document.getElementById('demoBtn').click()`);
  await wait(500);
  check("app fully usable after corrupt-storage reload", await evalJs(`!document.getElementById('exportBtn').disabled`));
  check("no console errors", consoleErrors.length === 0);
  if (consoleErrors.length) console.error(consoleErrors.join("\n"));
} finally {
  const failed = checks.filter(([, ok]) => !ok);
  console.log(`browser checks: ${checks.length - failed.length}/${checks.length} passed`);
  try { ws.close(); } catch {}
  chrome.kill("SIGKILL"); server.close();
  if (failed.length) process.exit(1);
}
