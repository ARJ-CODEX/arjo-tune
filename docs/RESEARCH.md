# ARJO Tune research notes

By A.R.J. Project page: https://github.com/ARJ-CODEX

These notes summarize generic market and standards research in original
words. No third-party product, company, or person is named, and no external
text is copied.

## What users value in audio editors and ringtone makers

- A visual waveform with draggable start and end points is the expected core
  interaction; the fastest tools reach export in a few taps.
- Fade in and fade out are repeatedly praised because they remove abrupt,
  jarring cuts.
- Broad import format support, direct ringtone use on the phone, and fast
  conversion are common strengths of focused cutters.
- Full production suites offer precision but bury ringtone export under many
  steps and a steep learning curve.

## Recurring weaknesses and complaints

- Trim precision: users report re-saving several times, nudging cut points,
  and zoom behavior that centers on the track instead of the working point.
- Heavy advertising on free tiers, premium upsells, watermarks, file-size
  limits, and export locks in online tools.
- Format conversion artifacts on some codecs, and missing options such as
  setting general system sounds.
- Tools optimized only for ready-made tone libraries have basic editing;
  tools optimized for production are slow for a single ringtone.

## Features commonly placed behind payment

- Ad removal, premium tone libraries and credits, advanced/AI generation,
  higher export quality or format choice, and cloud features.
- In several tools the basic cut remains free, which sets the expectation
  that trimming and fades must never be paywalled.

## Standards and platform facts applied

- The Web Audio standard provides decoding of complete files into raw PCM,
  sample-accurate node graphs, filters, convolution with impulse responses,
  and offline rendering. Decoded audio is uncompressed in memory (roughly
  23 MB per stereo minute at 48 kHz), so file-size limits and honest memory
  guidance matter.
- Microphone capture requires a secure context and explicit permission;
  recorded container formats vary by platform and must be decoded after
  recording stops. Streams must be stopped to release the microphone.
- A single audio context per app, suspended or closed when idle, avoids
  exhausting platform audio resources.
- Hybrid Android shells and desktop shells share one web codebase; the
  desktop renderer must stay sandboxed with context isolation, no Node
  integration, validated IPC, and navigation restrictions, because any
  script injection would otherwise reach native capabilities.
- Installable web apps need accurate manifest icons, including a maskable
  icon whose artwork stays inside the safe zone.

## Differentiating decisions for ARJO Tune

- Precision first: waveform dragging plus numeric start/end fields to two
  decimals, loop preview of the fully processed result, and preview that is
  byte-for-byte the same render as export.
- Paid-tier features free where feasible: fades, normalize, speed, reverse,
  echo, generated space, filters, three-band equalizer with presets, loop
  preview, recording, project drafts, and lossless export, with no ads and
  no watermark.
- Honest codec limits: import is limited to formats the device engine can
  decode and failures are explained; export is lossless 16-bit WAV only,
  because this build contains no MP3 encoder and must not claim one.
- Privacy by architecture: audio never leaves the device; drafts store
  settings only.
- Distinct ARJO identity: dominant glossy red, glossy black, and shiny gold,
  with an equalizer-rail menu and animated level bars.
