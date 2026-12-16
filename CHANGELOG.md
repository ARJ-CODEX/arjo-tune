# Changelog

All notable changes to ARJO Tune by A.R.J are recorded here.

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
