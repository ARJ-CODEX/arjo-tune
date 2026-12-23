/* ARJO Tune preload: one narrow function, no raw IPC. Copyright (c) A.R.J. */
"use strict";
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("arjoTuneDesktop", Object.freeze({
  getVersion: () => ipcRenderer.invoke("arjo-tune:version"),
  /* One narrow export-save call; the main process owns the Save-As
     dialog and the write, and reports saved/canceled/failed honestly
     (a blob download in Electron has no such confirmation). */
  saveExport: (request) => ipcRenderer.invoke("arjo-tune:save-export", request)
}));
