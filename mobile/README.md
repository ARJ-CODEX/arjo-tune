# ARJO Tune for Android

By A.R.J. Project page: https://github.com/ARJ-CODEX

The Android app is a Capacitor shell around the shared ARJO Tune web code in
the repository root. The studio, effects, recording, drafts, and WAV export
are identical to the Windows build and work offline.

## Build

1. Install dependencies in this folder: `npm install`
2. Create the native Android project once: `npm run stage && npx cap add android`
3. Stage the web code and sync: `npm run sync`
4. Open the native project: `npm run open`
5. Build a signed release in the Android toolchain with your own signing key.
   No signing secrets are stored in this repository.

Microphone permission is requested only when recording starts, and the
microphone stream is stopped as soon as recording ends. Cleartext traffic is
disabled and mixed content is not allowed.
