# ARJO Tune 1.0.5 for Android

An installable Android audio editor and ringtone maker by A.R.J. Import or record audio, select the exact part on the waveform, shape it with fades, normalize, speed, reverse, echo, generated space, filters, and a three-band equalizer, preview it in a loop, and export a lossless WAV ringtone. Everything runs on the device and works offline, with no ads and no watermark.

- Back law: Back on the main screen now asks Stay or Exit first, with a clear warning when unsaved work or a running operation would be lost. Internal Back stays immediate unless a form has unsaved changes.
- Android export now uses the system save dialog: the WAV is written through the native save bridge and success is shown only after the write finishes, with cancelling the dialog reported honestly as cancelled. Exports too large for that dialog (about 52 MB) are refused plainly instead of failing silently.
- Slider drags update their label and the waveform live and render once on release, so preview playback is no longer interrupted while dragging; play, export, and save still flush the latest settings first.
- Compressed audio imports over 40 MB are refused with a clear message, because decoded audio expands in memory; WAV imports keep the 120 MB ceiling with the 30-minute limit checked from the header.
- Hidden controls (such as Undo delete before anything is deleted) now stay hidden on every screen, and restoring a deleted draft into a full draft list is reported instead of evicting a live draft.
- Signed with the A.R.J Android release key (certificate SHA-256 `9aa27638b892a5b50a9501d4039a158b54abbb75e5b633234c76dacfa7e9afdc`). Android only.
- Official downloads: https://github.com/ARJ-CODEX/arjo-tune/releases (tag `v1.0.5`). Verify assets against `SHA256SUMS`.
