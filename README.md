# ARJO Tune

By A.R.J. Project page: https://github.com/ARJ-CODEX

ARJO Tune is an installable Android and Windows audio editor and ringtone
maker. Import or record audio, select the exact part on the waveform, shape
it with fades, normalize, speed, reverse, echo, generated space, filters,
and a three-band equalizer, preview it in a loop, and export a lossless WAV
ringtone. Everything runs on the device and works offline, with no ads and
no watermark.

![ARJO Tune icon](icon-512.png)

<!-- download-status:start -->
## Download

**Current version:** 1.0.2 (development version on `main`)

**Official downloads:** [GitHub Releases](https://github.com/ARJ-CODEX/arjo-tune/releases)

No GitHub Release has been published for this app yet, so there is no official installer to download from that page today. The link is kept here so the first official release is easy to find.

| Platform | Availability | Install |
| --- | --- | --- |
| Android | APK build configured; not published as a GitHub Release | When published, download the official APK, open it, and allow installation from that source if Android asks. |
| Windows | NSIS installer and portable builds configured; not published as a GitHub Release | When published, run the installer or portable executable from the official release. |
| Linux | No dedicated Linux package | No Linux installer is currently offered; do not use unofficial packages claiming to be this app. |

### Verify before installing

- Download only from the official GitHub Releases page above.
- When release assets are published, verify the SHA-256 checksum if a checksum file is provided with that release. No checksum is claimed here for an unpublished or older asset.
- Android release signing and Windows code signing require owner signing material. Until a release explicitly states otherwise, treat Android builds as debug-signed or unsigned and Windows builds as unsigned; operating-system warnings may appear.
- See [CHANGELOG.md](CHANGELOG.md) for version history and update notes. Back up or export your data before updating when the app provides an export option.
<!-- download-status:end -->

## Features

- Import any audio format the device engine can decode, with plain-language
  errors for unsupported codecs; record from the microphone where permitted,
  with full stream cleanup; built-in demo tone for immediate use.
- Waveform selection by drag plus numeric start/end fields for precision.
- Play/pause/stop preview of the fully processed render, with loop preview.
- Trim/cut, fade in/out, volume gain, peak normalize, speed, reverse, echo,
  generated reverb-like space, low-pass/high-pass filters, and a Bass/Mid/
  Treble equalizer with presets.
- 30-second ringtone cap applied after speed (optional; uncapped renders
  up to 10 minutes) and lossless 16-bit WAV export. MP3
  export is not claimed, because this build contains no MP3 encoder.
- Project drafts that store edit settings locally with delete undo,
  same-name overwrite confirmation, and storage-failure safety; an in-app
  guide; and a
  Pro supporter path with offline license-key activation and no fake
  checkout.

## Platforms

- **Android:** Capacitor shell in `mobile/` (see `mobile/README.md`).
- **Windows:** hardened Electron shell in `desktop/` (see
  `desktop/README.md`), producing NSIS installer and portable builds.
- The shared app code is plain HTML, CSS, and JavaScript in this folder and
  also installs as an offline web app where supported.

## Development

- `npm test` runs the automated test suite (synthetic audio buffers).
- `node tests/browser-check.mjs` runs the Chromium interaction check and
  captures screenshots into `docs/`.

## Documentation

- `GUIDE.md` — complete user guide (also inside the app).
- `docs/RESEARCH.md` — generic market and standards research.
- `docs/LESSONS_LEARNED.md` — decisions, bugs, and reusable lessons.
- `CHANGELOG.md` — release history.

## Bug reports and contributor credit

A person who submits a valid bug report that A.R.J verifies may opt in to public credit as a development contributor. With explicit consent, the contributor's chosen display name and GitHub profile may be listed in `CONTRIBUTORS.md` and linked from the README or guide.

Credit is never added without both verification and consent. Reporters may remain anonymous or use a pseudonym. Do not include passwords, API keys, private files, personal data, or unredacted security details in a public report. Duplicate, spam, self-promotional, abusive, or unverifiable reports are not eligible for credit.

Contributor credit is recognition only. It does not transfer ownership, copyright, licensing rights, payment rights, or project decision authority. A.R.J remains the owner of this app. A credited contributor may request correction or removal of their public credit. See `CONTRIBUTING.md` for the reporting and opt-in process.

## License

Proprietary A.R.J license; see the `LICENSE` file. Copyright (c) A.R.J.
All rights reserved.
