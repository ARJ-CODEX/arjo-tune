# ARJO Tune for Windows

By A.R.J. Project page: https://github.com/ARJ-CODEX

The Windows app is a hardened Electron shell around the shared ARJO Tune web
code in the repository root: sandboxed renderer, context isolation, no Node
integration, navigation and window-open restrictions, a single narrow IPC
function, single-instance behavior, and microphone permission only for
in-app recording.

## Build

1. Install dependencies in this folder: `npm install`
2. Run during development: `npm start`
3. Build installers: `npm run dist` (NSIS installer and portable executable)

Unsigned builds may trigger operating-system warnings until signed with a
code-signing certificate owned by A.R.J. No signing secrets are stored in
this repository.
