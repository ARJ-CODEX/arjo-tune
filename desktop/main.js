/* ARJO Tune for Windows (Electron). Copyright (c) A.R.J. All rights reserved. */
"use strict";
const { app, BrowserWindow, shell, Menu, ipcMain } = require("electron");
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
}

app.on("second-instance", () => {
  if (mainWindow) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.focus(); }
});

/* Narrow, validated IPC: report the app version only. */
ipcMain.handle("arjo-tune:version", (event) => {
  if (!mainWindow || event.sender !== mainWindow.webContents) return "";
  return app.getVersion();
});

app.whenReady().then(createWindow);
app.on("activate", () => { if (!mainWindow) createWindow(); });
app.on("window-all-closed", () => { clearTimers(); app.quit(); });
app.on("before-quit", clearTimers);
