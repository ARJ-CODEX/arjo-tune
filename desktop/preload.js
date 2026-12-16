/* ARJO Tune preload: one narrow function, no raw IPC. Copyright (c) A.R.J. */
"use strict";
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("arjoTuneDesktop", Object.freeze({
  getVersion: () => ipcRenderer.invoke("arjo-tune:version")
}));
