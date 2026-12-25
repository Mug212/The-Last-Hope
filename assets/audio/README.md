# Recorded sounds

The game makes every sound itself. A recording placed here replaces the synthetic one **by file name**, with no code change.
Add `_1`, `_2` and so on for variations. Accepted: `.wav`, `.mp3`, `.ogg`, `.m4a`. Every file needs a row in `../LICENSES.md`.

**Best value first:** `gun_shepherd`, `gun_longinus`, `gun_volk`, `gun_sable`. Record or pick them **dry** (close, no echo). The game adds the valley, courtyard or room itself.

Then: `bolt_longinus_lift`, `bolt_longinus_pull`, `bolt_longinus_push`, `bolt_longinus_lock` (and the same four for `shepherd`), `mag_out`, `mag_in`, `release`, `round_in`, `step_snow`, `step_gravel`, `step_grating`, `step_concrete`, `gong`, `ricochet`.
The full list is the names in `src/audio/synth.ts`.

`voice/kalimah.mp3` is separate. It is the real recording for the death scene and is never replaced by anything synthetic.
