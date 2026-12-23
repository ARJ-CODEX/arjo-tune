/* ARJO Tune for Windows (Electron). Copyright (c) A.R.J. All rights reserved. */
"use strict";
const { app, BrowserWindow, shell, Menu, ipcMain, dialog } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

app.enableSandbox();
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) { app.quit(); }

let mainWindow = null;
const timers = new Set();
function clearTimers() { for (const t of timers) clearTimeout(t); timers.clear(); }

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1220, height: 860, minWidth: 380, minHeight: 560,
    backgroundColor: "#160404",
    icon: path.join(__dirname, "..", "icon-512.png"),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      webviewTag: false,
      allowRunningInsecureContent: false
    }
  });
  Menu.setApplicationMenu(null);
  mainWindow.loadFile(path.join(__dirname, "..", "index.html"));
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith("file://")) event.preventDefault();
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  /* Only the microphone (for in-app recording) may be granted, nothing else. */
  mainWindow.webContents.session.setPermissionRequestHandler((_wc, permission, callback) => {
    callback(permission === "media");
  });
  mainWindow.on("closed", () => { mainWindow = null; });

  /* Back law (2026-12-17): closing the window asks Stay/Exit in-app first,
     with a warning when unsaved work or a running operation would be lost. */
  {
    const w = mainWindow;
    let allowClose = false, exitPromptOpen = false;
    w.on("close", (event) => {
      if (allowClose) return;
      event.preventDefault();
      if (exitPromptOpen) return;
      exitPromptOpen = true;
      w.webContents.executeJavaScript(
        "window.__arjRequestExit ? window.__arjRequestExit() : true")
        .then((ok) => {
          exitPromptOpen = false;
          if (ok) { allowClose = true; if (!w.isDestroyed()) w.close(); }
        })
        .catch(() => {
          exitPromptOpen = false; allowClose = true;
          if (!w.isDestroyed()) w.close();
        });
    });
    w.webContents.on("will-prevent-unload", (event) => {
      if (allowClose) event.preventDefault();
    });
  }

}

app.on("second-instance", () => {
  if (mainWindow) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.focus(); }
});

/* Narrow, validated IPC: report the app version only. */
ipcMain.handle("arjo-tune:version", (event) => {
  if (!mainWindow || event.sender !== mainWindow.webContents) return "";
  return app.getVersion();
});

/* Validated WAV export save: plain .wav file name only, bounded size,
   real Save-As dialog; cancel and write failure are reported as such,
   never as a successful export. */
const MAX_EXPORT_BYTES = 200 * 1024 * 1024;
ipcMain.handle("arjo-tune:save-export", async (event, request) => {
  if (!mainWindow || event.sender !== mainWindow.webContents)
    return { status: "failed" };
  const name = request && request.name;
  const mime = request && request.mime;
  const base64 = request && request.base64;
  if (typeof name !== "string" || !name || name.length > 120 ||
      /[\\/:*?"<>|\u0000-\u001f]/.test(name) ||
      name !== path.basename(name) ||
      path.extname(name).toLowerCase() !== ".wav" ||
      mime !== "audio/wav" ||
      typeof base64 !== "string" || !base64 ||
      base64.length > Math.ceil(MAX_EXPORT_BYTES / 3) * 4 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(base64))
    return { status: "failed" };
  const bytes = Buffer.from(base64, "base64");
  if (!bytes.length || bytes.length > MAX_EXPORT_BYTES)
    return { status: "failed" };
  try {
    const choice = await dialog.showSaveDialog(mainWindow, {
      title: "Save ARJO Tune export",
      defaultPath: name,
      filters: [{ name: "WAV audio", extensions: ["wav"] }]
    });
    if (choice.canceled || !choice.filePath) return { status: "canceled" };
    await fs.promises.writeFile(choice.filePath, bytes);
    return { status: "saved" };
  } catch {
    return { status: "failed" };
  }
});

app.whenReady().then(createWindow);
app.on("activate", () => { if (!mainWindow) createWindow(); });
app.on("window-all-closed", () => { clearTimers(); app.quit(); });
app.on("before-quit", clearTimers);
