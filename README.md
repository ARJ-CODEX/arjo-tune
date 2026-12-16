# ARJO Tune

By A.R.J. Project page: https://github.com/ARJ-CODEX

ARJO Tune is an installable Android and Windows audio editor and ringtone
maker. Import or record audio, select the exact part on the waveform, shape
it with fades, normalize, speed, reverse, echo, generated space, filters,
and a three-band equalizer, preview it in a loop, and export a lossless WAV
ringtone. Everything runs on the device and works offline, with no ads and
no watermark.

![ARJO Tune icon](icon-512.png)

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

## License

Proprietary A.R.J license; see the `LICENSE` file. Copyright (c) A.R.J.
All rights reserved.
