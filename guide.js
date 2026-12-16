/* ARJO Tune in-app guide. Copyright (c) A.R.J. All rights reserved. */
"use strict";
window.ARJOTuneGuide = [
    ["Download", ["Current version: 1.0.2 (development version on main)", "Official downloads: GitHub Releases: https://github.com/ARJ-CODEX/arjo-tune/releases", "No GitHub Release has been published for this app yet, so there is no official installer to download from that page today. The link is kept here so the first official release is easy to find.", "Platform availability and install steps:", "| Android — APK build configured; not published as a GitHub Release — When published, download the official APK, open it, and allow installation from that source if Android asks. — | Windows — NSIS installer and portable builds configured; not published as a GitHub Release — When published, run the installer or portable executable from the official release. — | Linux — No dedicated Linux package — No Linux installer is currently offered; do not use unofficial packages claiming to be this app. |", "Verify before installing", "- Download only from the official GitHub Releases page above. - When release assets are published, verify the SHA-256 checksum if a checksum file is provided with that release. No checksum is claimed here for an unpublished or older asset. - Android release signing and Windows code signing require owner signing material. Until a release explicitly states otherwise, treat Android builds as debug-signed or unsigned and Windows builds as unsigned; operating-system warnings may appear. - See CHANGELOG.md: CHANGELOG.md for version history and update notes. Back up or export your data before updating when the app provides an export option."]],
    ["ARJO Tune guide", [
    "ARJO Tune turns a song, voice note, or recording into a clean ringtone, alarm, or alert sound. Everything runs on your device and works offline. No account, no ads, no watermark."
  ]],
  ["1. Load audio", [
    "Choose Import audio and pick a file. ARJO Tune accepts any format your device's browser engine can decode, commonly WAV, MP3, M4A/AAC, OGG/Opus, FLAC, and WebM audio. If a codec is not supported on your device, the app says so plainly instead of failing silently.",
    "Choose Record to capture from the microphone where the platform permits it. Recording asks for permission first, stops automatically at 10 minutes, and the microphone stream is fully stopped when you finish, hide, or leave the app.",
    "Load demo tone creates a short built-in melody so you can try every control immediately, without a file."
  ]],
  ["2. Choose the exact part", [
    "Drag across the waveform to select the part to keep. The selected region glows red; the rest dims.",
    "For precision, type Selection start and Selection end in seconds with millisecond precision (three decimals). Select all, First 15 s, and First 30 s give quick starting points.",
    "The ringtone cap limits the exported clip to 30 seconds after Speed is applied, which suits most phones. Turn it off for longer clips, alarms, or samples, up to a 10-minute render."
  ]],
  ["3. Preview", [
    "Press the round play button to hear the fully processed result, not the raw file. Pressing it again pauses, and Play resumes where you left off; Stop returns to the beginning. Loop preview repeats the clip so you can judge how it will sound as a ringtone.",
    "Stop ends playback immediately. Changing any control re-renders the preview automatically."
  ]],
  ["4. Shape the sound", [
    "Fade in and Fade out soften abrupt starts and endings.",
    "Volume gain raises or lowers level in decibels. Normalize loudness brings the loudest peak to a consistent level, which fixes quiet recordings.",
    "Speed changes playback rate from 0.25x to 3x and changes pitch with it, like classic tape. Reverse plays the selection backwards."
  ]],
  ["5. Effects and equalizer", [
    "Echo adds repeating reflections; Echo delay sets their spacing.",
    "Space adds a generated reverb-like tail built from a synthesized impulse response. It is an original generated space, not a sampled room.",
    "Low-pass and high-pass filters remove harsh highs or rumble. The equalizer adjusts Bass, Mid, and Treble, with Flat, Warm, Bright, and Voice presets."
  ]],
  ["6. Save a project draft", [
    "Name the clip and choose Save project draft. Drafts store every edit setting plus source details on this device only. The audio itself is not copied into storage.",
    "To continue later, re-import the same file, open Projects, and choose Apply settings. Delete can be undone with Undo delete, and saving over a draft with the same name asks for confirmation first. If device storage is full, the app says so and changes nothing. Drafts stay in sync across open tabs, and the list keeps at most 60 drafts; saving past that removes the oldest and says so."
  ]],
  ["7. Export", [
    "Export WAV writes a lossless 16-bit WAV file. Android and Windows accept WAV for ringtones, notifications, and alarms, and the quality is exact.",
    "MP3 export is not offered in this build because it contains no MP3 encoder. ARJO Tune never labels a file as a format it did not truly write.",
    "On Android, move the exported file to the Ringtones folder or pick it in sound settings. On Windows, use it in sound settings or any media app."
  ]],
  ["Pro", [
    "The free edition includes every editing feature. Pro is a supporter upgrade activated by an offline license key in the Pro view; no account is required.",
    "Payment is not processed inside this build and no fake checkout is shown. Official details, when published by A.R.J, appear at github.com/ARJ-CODEX."
  ]],
  ["Data safety and privacy", [
    "Audio never leaves your device. There is no upload, account, tracking, or advertising.",
    "Drafts and the Pro license state are stored locally in the app. Clearing app data removes them; exported WAV files remain wherever you saved them.",
    "Imported file names and project names are treated as plain text and cannot inject markup into the app."
  ]],
  ["Troubleshooting", [
    "A file will not import: the codec is probably not decodable on this device. Convert it to WAV or MP3 elsewhere, or try another file.",
    "Recording is unavailable: microphone permission was denied, no microphone exists, or the page is not in a secure context. Check system and app permissions.",
    "The export is quieter or louder than expected: adjust Volume gain, or turn Normalize loudness off to keep the original level.",
    "The clip is shorter than the selection: the 30-second ringtone cap is on, or Speed above 1x shortened it. Both are shown by the time label.",
    "Files up to 120 MB and 30 minutes are accepted. Decoded audio is uncompressed, so longer material should be imported in sections; renders are capped at 10 minutes with the ringtone cap off."
  ]],
  ["Platform notes", [
    "Android: installable app shell with the same studio, offline support, and touch waveform selection.",
    "Windows: desktop app with keyboard access, Escape to close dialogs, and Back navigation. Unsaved-edit confirmation appears only when settings would actually be lost.",
    "Reduced-motion system settings are respected throughout the interface."
  ]],
  ["About", [
    "ARJO Tune by A.R.J. Project page: github.com/ARJ-CODEX. Proprietary A.R.J license; see the LICENSE file in the repository."
  ]],
  ["Bug reports and contributor credit", ["A person who submits a valid bug report that A.R.J verifies may opt in to public credit as a development contributor. With explicit consent, the chosen display name and GitHub profile may be listed in CONTRIBUTORS.md and linked from the README or guide.", "Credit is never added without both verification and consent. Reporters may remain anonymous or use a pseudonym. Do not include passwords, API keys, private files, personal data, or unredacted security details in a public report. Duplicate, spam, self-promotional, abusive, or unverifiable reports are not eligible for credit.", "Contributor credit is recognition only. It does not transfer ownership, copyright, licensing rights, payment rights, or project decision authority. A.R.J remains the owner of this app. A credited contributor may request correction or removal of their public credit. See CONTRIBUTING.md for the reporting and opt-in process."]]
];
