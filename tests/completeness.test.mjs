/* Completeness and honesty regressions. Copyright (c) A.R.J. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

test("Android and Windows build workflows are configured", () => {
  const android = read(".github/workflows/android.yml");
  const windows = read(".github/workflows/windows.yml");
  assert.match(android, /cap add android/);
  assert.match(android, /assembleDebug/);
  assert.match(android, /upload-artifact/);
  assert.match(windows, /windows-latest/);
  assert.match(windows, /upload-artifact/);
  assert.doesNotMatch(android + windows, /secrets\./, "no signing secret is required to build");
});

test("no placeholder or fake-payment UI is shipped", () => {
  const ui = read("app.js") + read("index.html");
  assert.doesNotMatch(ui, /coming soon/i);
  assert.doesNotMatch(ui, /\b0x[0-9a-fA-F]{40}\b/, "no wallet address");
});

test("Pro is a supporter badge only and hardware back is handled", () => {
  assert.doesNotMatch(read("index.html"), /priority feature requests/i);
  assert.match(read("app.js"), /backButton/);
});
