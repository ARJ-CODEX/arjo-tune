# Changelog

Official downloads: https://github.com/ARJ-CODEX/arjo-tune/releases

All notable changes to ARJO Tune by A.R.J are recorded here.

## [1.0.6] - 2026-12-26

- Added the A.R.J link icons (GitHub, apps home, and coffee donate) in the app. No Pro checkout is configured in this release, and no payment is taken in the app; to support A.R.J, use the coffee (donate) icon in the app or the official donate page: https://arj-donate.pages.dev. The free version is complete.

## [1.0.5] - 2026-12-24

- Back law: Back on the main screen and closing the desktop window now ask Stay or Exit first, with a clear warning when unsaved work or a running operation would be lost. Internal Back stays immediate unless a form has unsaved changes.
- Android export now uses the system save dialog: the WAV is written through the native save bridge and success is shown only after the write finishes, with cancelling the dialog reported honestly as cancelled. Exports too large for that dialog (about 52 MB) are refused plainly instead of failing silently.
- Slider drags update their label and the waveform live and render once on release, so preview playback is no longer interrupted while dragging; play, export, and save still flush the latest settings first.
- Compressed audio imports over 40 MB are refused with a clear message, because decoded audio expands in memory; WAV imports keep the 120 MB ceiling with the 30-minute limit checked from the header.
- Hidden controls (such as Undo delete before anything is deleted) now stay hidden on every screen, and restoring a deleted draft into a full draft list is reported instead of evicting a live draft.

## [1.0.4] - 2026-12-23

- Back law: Back on the main screen and closing the desktop window now ask Stay or Exit first, with a clear warning when unsaved work or a running operation would be lost. Internal Back stays immediate unless a form has unsaved changes.
- Android export now uses the system save dialog: the WAV is written through the native save bridge and success is shown only after the write finishes, with cancelling the dialog reported honestly as cancelled. Exports too large for that dialog (about 52 MB) are refused plainly instead of failing silently.
- Slider drags update their label and the waveform live and render once on release, so preview playback is no longer interrupted while dragging; play, export, and save still flush the latest settings first.
- Compressed audio imports over 40 MB are refused with a clear message, because decoded audio expands in memory; WAV imports keep the 120 MB ceiling with the 30-minute limit checked from the header.
- Hidden controls (such as Undo delete before anything is deleted) now stay hidden on every screen.

## 1.0.3 — 2026-12-16

- Completeness audit: Pro copy now describes only the supporter badge that exists in this build, Android hardware Back steps through views before exiting, the Android build guide includes creating the native project, and Android/Windows build workflows were added.

- Added a prominent Download section near the top of the README and guide with the current release version, honest platform availability, official GitHub Releases link, install steps, checksum guidance, signing status, and changelog link.

- Added an opt-in contributor-credit policy for verified bug reporters, with consent, privacy, and anti-spam safeguards.

## 1.0.2

- Multi-tab safety: draft save/delete/undo re-read storage first and a
  storage-event listener syncs drafts and license state across tabs, so
  one tab can never silently overwrite another tab's drafts. Corrupt or
  partially invalid stored drafts are preserved verbatim under a backup
  key (the first backup is never overwritten) before any save can replace
  them; restoring a deleted draft into a full 60-draft list is reported
  instead of silently dropping it, and saving past the limit says the
  oldest draft was removed.
- Oversized renders are refused before any large allocation: the rendered
  length is estimated first, and with the ringtone cap on only the input
  that can contribute to the first 30 s is speed-shifted. Export and
  playback flush any pending debounced render, so they never use stale
  audio from before the last control change; empty exports and Windows
  reserved filenames (CON, PRN, ...) are handled plainly.
- Lifecycle: waveform drags end on pointer-cancel, recorder error-then-stop
  is handled once, export blob URLs are tracked and revoked on cleanup,
  the resize observer disconnects on page hide and re-attaches on
  back/forward-cache restore, decoding never resurrects a closing page,
  and closing while recording asks first.
- Layout: no horizontal overflow at 280 px or with a large browser font
  in any view, all touch targets are at least 44 px, and the smallest
  text was raised for readability. The offline shell answers 503 instead
  of failing when an uncached file is requested offline, and CI now runs
  syntax, unit/stress, icon/manifest, and Chromium checks.

## 1.0.1

- Ringtone cap now applies after speed, so the export never exceeds 30 s
  with the cap on; uncapped renders are capped at 10 minutes with a clear
  message, imports at 30 minutes, and recording at 10 minutes.
- Time labels never show 60 seconds; selection fields use millisecond
  precision; overlapping fades no longer crush short clips; normalize
  boost is capped and normalize plus gain cannot hard-clip; non-finite
  samples render as silence.
- Generated-space convolution uses bounded-memory overlap-add FFT blocks.
- Draft save/delete are transactional against storage failure, deleting a
  draft can be undone, and replacing a same-name draft asks first.
- Recording and playback race guards prevent orphaned microphone streams
  and playback nodes; pause now resumes; cleanup runs on page hide.
- In-app guide gained the Pro section and matches GUIDE.md.

## 1.0.0

- Initial release for Android (Capacitor) and Windows (Electron), plus an
  installable offline web build.
- Audio import with honest codec errors, microphone recording with full
  stream cleanup, and a built-in demo tone.
- Waveform selection with drag and numeric precision, loop preview of the
  processed render, and play/pause/stop transport.
- Trim, fades, gain, peak normalize, speed, reverse, echo, generated
  reverb-like space, low-pass/high-pass filters, and a three-band equalizer
  with presets.
- Optional 30-second ringtone cap and lossless 16-bit WAV export; MP3 is
  not claimed without a real encoder.
- Project drafts stored locally, complete in-app guide, and a Pro supporter
  path with offline license activation and no fake payment.
- Distinct ARJO identity: dominant glossy red, glossy black, shiny gold,
  equalizer-rail menu, and a bold red icon with gold waveform bars.
