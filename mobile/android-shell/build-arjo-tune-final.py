#!/usr/bin/env python3
"""ARJO Tune final APK: canonical hardened shell + ArjNativeSave bridge.

The shipped Android shell is the manual WebView shell (only
ArjNative.exitApp in the shared template), not Capacitor, so WAV export
needs its own native save path in that shell: window.ArjNativeSave
.saveBase64(name, mime, base64) opens the system save dialog
(ACTION_CREATE_DOCUMENT), decodes the base64 and writes the bytes
through the ContentResolver on a background thread, and only then calls
window.__arjBinarySaved(ok, cancelled). Cancelling the dialog reports
(false, true); a write failure reports (false, false); success is
reported only after the write finished, never on dialog launch.

This driver reuses the canonical shell pipeline from the A.R.J
native-build workspace unchanged and only extends the shell template
with the bridge below, so the exact bridge source that ships is
reviewable in this repository. Signing, verification, and checksum
handling stay in the canonical pipeline. No secrets are read or
printed here.
"""
import importlib.util, pathlib

NB = pathlib.Path.home() / "workspace" / "native-build"
spec = importlib.util.spec_from_file_location(
    "shells", NB / "build-android-shells.py")
shells = importlib.util.module_from_spec(spec)
spec.loader.exec_module(shells)

SAVE_BRIDGE = '''
    // Native binary save bridge: system save dialog, honest result.
    private String pendingSaveBase64;
    private boolean saveInFlight;

    public class SaveBridge {
        @JavascriptInterface public void saveBase64(final String filename,
                final String mime, final String base64) {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    if (saveInFlight) { notifyBinarySaved(false, false); return; }
                    if (base64 == null || base64.length() == 0) {
                        notifyBinarySaved(false, false);
                        return;
                    }
                    // About 70 MB base64 ceiling (about 52 MB of WAV),
                    // matching the web layer: the string is held whole
                    // here and decoded whole, so larger exports are
                    // refused honestly as too-large, never OOM-killed.
                    if (base64.length() > 73400320) {
                        notifyBinarySaved(false, false, "too-large");
                        return;
                    }
                    saveInFlight = true;
                    pendingSaveBase64 = base64;
                    try {
                        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                        intent.addCategory(Intent.CATEGORY_OPENABLE);
                        intent.setType((mime == null || mime.length() == 0)
                                ? "application/octet-stream" : mime);
                        intent.putExtra(Intent.EXTRA_TITLE,
                                (filename == null || filename.length() == 0)
                                        ? "arjo-tune-export.wav" : filename);
                        startActivityForResult(intent, 43);
                    } catch (Exception e) {
                        saveInFlight = false;
                        pendingSaveBase64 = null;
                        notifyBinarySaved(false, false);
                    }
                }
            });
        }
    }

    private void notifyBinarySaved(final boolean ok, final boolean cancelled) {
        notifyBinarySaved(ok, cancelled, null);
    }

    private void notifyBinarySaved(final boolean ok, final boolean cancelled,
            final String reason) {
        runOnUiThread(new Runnable() {
            @Override public void run() {
                if (web != null) {
                    // reason is only ever an internal constant ("too-large").
                    web.evaluateJavascript(
                        "window.__arjBinarySaved&&window.__arjBinarySaved("
                        + (ok ? "true" : "false") + ","
                        + (cancelled ? "true" : "false") + ","
                        + (reason == null ? "null" : "\\\"" + reason + "\\\"")
                        + ")", null);
                }
            }
        });
    }

    private void handleSaveResult(int res, Intent data) {
        final String base64 = pendingSaveBase64;
        pendingSaveBase64 = null;
        if (res != RESULT_OK || data == null || data.getData() == null) {
            saveInFlight = false;
            notifyBinarySaved(false, true); // user cancelled the dialog
            return;
        }
        if (base64 == null) {
            saveInFlight = false;
            notifyBinarySaved(false, false);
            return;
        }
        final Uri uri = data.getData();
        new Thread(new Runnable() {
            @Override public void run() {
                boolean ok = false;
                java.io.OutputStream os = null;
                try {
                    byte[] bytes = android.util.Base64.decode(
                            base64, android.util.Base64.DEFAULT);
                    os = getContentResolver().openOutputStream(uri, "wt");
                    if (os != null && bytes.length > 0) {
                        os.write(bytes);
                        os.flush();
                        ok = true;
                    }
                } catch (Exception e) {
                    ok = false;
                } finally {
                    if (os != null) {
                        try { os.close(); } catch (Exception e) { ok = false; }
                    }
                }
                saveInFlight = false;
                notifyBinarySaved(ok, false);
            }
        }).start();
    }
'''

main = shells.MAIN
# Register the save bridge next to ArjNative.
old = 'web.addJavascriptInterface(new ArjBridge(), "ArjNative");'
assert old in main
main = main.replace(
    old, old + '\n        web.addJavascriptInterface(new SaveBridge(), "ArjNativeSave");')
# Route the save-dialog result.
old = """        if (req == 42) {
            closeFileCb(WebChromeClient.FileChooserParams.parseResult(res, data));
        }"""
assert old in main
main = main.replace(old, old + """
        if (req == 43) {
            handleSaveResult(res, data);
        }""")
# Insert bridge code before handleBack.
old = "    private void handleBack() {"
assert old in main
main = main.replace(old, SAVE_BRIDGE + "\n" + old, 1)
# Drop pending save state on destroy.
old = "    @Override protected void onDestroy() {\n        closeFileCb(null);"
assert old in main
main = main.replace(
    old,
    "    @Override protected void onDestroy() {\n"
    "        pendingSaveBase64 = null;\n        saveInFlight = false;\n"
    "        closeFileCb(null);")
shells.MAIN = main

if __name__ == "__main__":
    app = [a for a in shells.apps if a["slug"] == "arjo-tune"][0]
    assert app["version"] == "1.0.5", app
    result = shells.build(app)
    print(result)
    print("ARJO TUNE FINAL OK")
