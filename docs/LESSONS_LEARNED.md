# Lessons learned

By A.R.J. Decisions, bugs, tests, and reusable lessons for ARJO Tune.

## Decisions

- Preview renders through the exact same DSP pipeline as export, so what
  the user hears is what the WAV contains. This avoids a second, divergent
  real-time effects graph.
- DSP lives in a pure `core.js` operating on channel arrays, so trim,
  fades, filters, echo, generated-space convolution, normalize, and WAV
  encoding are unit-tested in Node with synthetic buffers, independent of
  any browser audio device.
- Export is WAV only. Bundling no MP3 encoder and saying so plainly is
  better than a mislabeled file or a heavyweight encoder dependency.
- Project drafts store settings and source metadata only, never audio, so
  local storage stays small and private; re-import plus Apply restores the
  edit exactly.
- One shared audio context, created on first use and closed on unload;
  playback nodes, animation frames, render timers, recorder, and microphone
  tracks are all explicitly stopped. No zombie audio resources.
- The service worker caches assets independently with all-settled
  semantics, so a missing optional icon can never block offline install.

## Bugs and pitfalls avoided

- Selection end of zero is treated as "to the end" only during render;
  sanitization keeps stored settings valid and hostile values clamped.
- Normalize runs after fades and effects so the exported peak is the final
  peak, and gain is applied with hard clamping to prevent overflow samples.
- Generated-space convolution uses exact FFT convolution with an
  energy-normalized impulse response. A first sparse-tap version was still
  far too slow on long clips and was caught by the stress test; FFT
  convolution renders 30 seconds with every effect in well under a second.
- File and project names are rendered with text APIs only, and a strict
  content security policy blocks injected markup, inline script, and
  unexpected network destinations.
- Unsaved-changes confirmation appears only when an action would actually
  discard dirty settings, never on ordinary navigation.

## Testing

- Node test suite covers DSP math, WAV encoding/parsing, settings and
  project sanitization against hostile input, license checksum validation,
  filename safety, selection clamping, and a large-buffer stress render.
- Chromium checks cover desktop and phone layouts, demo loading, selection,
  effects, export bytes, draft save/apply, hostile project names, Escape
  and confirmation behavior, overflow, and console errors.
- Icon framing is proofed at launcher masks (circle, squircle, rounded
  square) and at 96/64/48/32 px, with a pixel audit for red dominance, zero
  white pixels, and transparent corners.

## Reusable for later apps

- Pure-core plus thin-shell structure, honest format claims, settings-only
  drafts, all-settled offline caching, and lifecycle cleanup checklists
  transfer directly to future ARJO applications.

## 1.0.2 re-review lessons

- Estimate output size before allocating: a limit checked after a
  speed-shift still allows the multi-gigabyte allocation it meant to prevent.
- Debounced rendering needs a flush before export/play, or the fastest
  click exports the previous settings.
- localStorage is shared across tabs: re-read before every mutation and
  listen for storage events, or tabs silently clobber each other.
- Preserve corrupt stored data verbatim (first backup wins) before any
  code path can overwrite it; report cap evictions instead of hiding them.
- Test the narrowest width (280 px) and a large browser font in every
  view, and measure touch targets instead of eyeballing them.

## Contributor credit policy

- Verified bug reporters may opt in to public credit by chosen display name and GitHub profile.
- Never publish contributor credit without both verification and explicit consent; anonymous and pseudonymous reporting must remain available.
- Keep private data, secrets, and sensitive security details out of public reports and contributor entries.
- Credit is recognition only and does not change A.R.J ownership, copyright, licensing, payment, or decision authority.
