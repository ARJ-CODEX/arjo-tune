# ARJO Tune user guide

By A.R.J. Project page: https://github.com/ARJ-CODEX

ARJO Tune turns a song, voice note, or recording into a clean ringtone,
alarm, or alert sound on Android and Windows. Everything runs on your device
and works offline. No account, no ads, no watermark.

<!-- download-status:start -->
## Download

**Current version:** 1.0.6 (2026-12-26)

**Official downloads:** [GitHub Releases](https://github.com/ARJ-CODEX/arjo-tune/releases) (tag `v1.0.6`)

Version 1.0.6 is a native Android release by A.R.J. Download `ARJO-Tune-1.0.6-android.apk` from the official GitHub Releases page above; it is signed with the A.R.J Android release key. There is no Web/PWA release.

### Verify before installing

- Download only from the official GitHub Releases page above.
- Verify the SHA-256 checksum of every downloaded asset against `SHA256SUMS` published with this release before installing or running it; checksum verification does not replace code signing.
- No Pro checkout is configured in this release, and no payment is taken in the app. To support A.R.J, use the coffee (donate) icon in the app or the official donate page: https://arj-donate.pages.dev. The free version is complete.
- See [CHANGELOG.md](CHANGELOG.md) for version history and update notes. Back up or export your data before updating when the app provides an export option.
<!-- download-status:end -->

## 1. Load audio

- **Import audio** accepts any format your device's browser engine can
  decode, commonly WAV, MP3, M4A/AAC, OGG/Opus, FLAC, and WebM audio. If a
  codec is unsupported on your device, the app says so plainly. Files up to
  120 MB and 30 minutes are accepted; decoded audio is uncompressed in
  memory, so longer material should be imported in sections.
- **Record** captures from the microphone where the platform permits it.
  Permission is requested first, recording stops automatically at
  10 minutes, and the microphone stream is fully stopped when you finish,
  hide, or leave the app.
- **Load demo tone** creates a short built-in melody so every control can be
  tried immediately, without a file.

## 2. Choose the exact part

Drag across the waveform to select the part to keep; the selected region
glows red. For precision, type **Selection start** and **Selection end** in
seconds with millisecond precision (three decimals). **Select all**, **First 15 s**, and **First 30 s**
give quick starting points. The **ringtone cap** limits the exported clip to 30
seconds after Speed is applied; turn it off for longer clips, alarms, or
samples, up to a 10-minute render.

## 3. Preview

The round play button plays the fully processed result, not the raw file.
**Loop preview** repeats the clip so you can judge it as a ringtone.
Pressing play again pauses and Play resumes where you left off; **Stop**
ends playback and returns to the beginning. Changing any control re-renders the
preview automatically, and preview uses the same render as export.

## 4. Shape the sound

- **Fade in / Fade out** soften abrupt starts and endings.
- **Volume gain** raises or lowers level in decibels. **Normalize loudness**
  brings the loudest peak to a consistent level, fixing quiet recordings.
- **Speed** changes rate from 0.25x to 3x and changes pitch with it, like
  classic tape. **Reverse** plays the selection backwards.

## 5. Effects and equalizer

- **Echo** adds repeating reflections; **Echo delay** sets their spacing.
- **Space** adds a generated reverb-like tail from a synthesized impulse
  response. It is an original generated space, not a sampled room.
- **Low-pass** and **high-pass** filters remove harsh highs or rumble.
- The **equalizer** adjusts Bass, Mid, and Treble, with Flat, Warm, Bright,
  and Voice presets.

## 6. Save a project draft

Name the clip and choose **Save project draft**. Drafts store every edit
setting plus source details on this device only; the audio itself is not
copied into storage. To continue later, re-import the same file, open
**Projects**, and choose **Apply settings**. **Delete** can be undone with
**Undo delete**, and saving over a draft with the same name asks first.
Drafts stay in sync if ARJO Tune is open in more than one tab, and the
list keeps at most 60 drafts (saving past that removes the oldest and
says so).
If device storage is full, the app says so and changes nothing.

## 7. Export

**Export WAV** writes a lossless 16-bit WAV file. Android and Windows accept
WAV for ringtones, notifications, and alarms, and the quality is exact.
MP3 export is not offered in this build because it contains no MP3 encoder;
ARJO Tune never labels a file as a format it did not truly write.

On Android, export opens the system save dialog so you choose where the
WAV file is written; cancelling it saves nothing. Then move the exported
file to the Ringtones folder or pick it in sound settings. On Windows,
export opens a Save-As dialog; use the file in sound settings or any
media app. Exports are limited to 200 MB.

## Pro

The free edition includes every editing feature. Pro is a supporter upgrade
activated by an offline license key in the Pro view; no account is required.
No Pro checkout is configured, payment is not processed inside this build,
and no fake checkout is shown. To support A.R.J, use the coffee (donate)
icon in the menu or at the bottom of the app, which opens the official
donate page: https://arj-donate.pages.dev. Only trust donation details on
that official page.

## Data safety and privacy

Audio never leaves your device. There is no upload, account, tracking, or
advertising. Drafts and license state are stored locally; clearing app data
removes them, while exported WAV files remain where you saved them. Imported
file names and project names are treated as plain text and cannot inject
markup into the app.

## Troubleshooting

- **A file will not import:** the codec is probably not decodable on this
  device. Convert it to WAV or MP3 elsewhere, or try another file.
- **Recording is unavailable:** microphone permission was denied, no
  microphone exists, or the context is not secure. Check system and app
  permissions.
- **Export level is unexpected:** adjust Volume gain, or turn Normalize
  loudness off to keep the original level.
- **The clip is shorter than the selection:** the 30-second ringtone cap is
  on, or Speed above 1x shortened it. The time label shows both durations.
- **Very long files feel heavy:** decoded audio is uncompressed. Working in
  sections keeps the app responsive.

## Platform notes

- **Android:** installable Capacitor app with touch waveform selection and
  offline support. See `mobile/README.md` for build steps and signing notes.
- **Windows:** hardened Electron app with keyboard access, Escape to close
  dialogs, and Back navigation. Unsaved-edit confirmation appears only when
  settings would actually be lost. See `desktop/README.md`.
- Reduced-motion system settings are respected throughout the interface.

## Bug reports and contributor credit

A person who submits a valid bug report that A.R.J verifies may opt in to public credit as a development contributor. With explicit consent, the contributor's chosen display name and GitHub profile may be listed in `CONTRIBUTORS.md` and linked from the README or guide.

Credit is never added without both verification and consent. Reporters may remain anonymous or use a pseudonym. Do not include passwords, API keys, private files, personal data, or unredacted security details in a public report. Duplicate, spam, self-promotional, abusive, or unverifiable reports are not eligible for credit.

Contributor credit is recognition only. It does not transfer ownership, copyright, licensing rights, payment rights, or project decision authority. A.R.J remains the owner of this app. A credited contributor may request correction or removal of their public credit. See `CONTRIBUTING.md` for the reporting and opt-in process.

## License

Proprietary A.R.J license; see the `LICENSE` file.

## Back button and exiting

Back inside the app returns to the previous screen or closes the open dialog immediately. If a form has unsaved changes, or an operation is running, Back first asks whether to discard or keep editing. On the main (root) screen, the Android Back button and closing the desktop window ask Stay or Exit before the app closes, with a clear warning when unsaved work or a running operation would be lost.
