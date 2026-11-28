# S7 Composer border beam: story spec

Status: approved by the user, 2026-11-28, after design review runs 1 to 5 (each FAIL, all findings fixed).

- Milestone: m3-ai-usage.
- Checks: C25, C26, C27.
- Mockup: `s7-composer-beam.mockup.html`, states 1 to 4.
- Depends on: M2 S1 merged and synced (it rewrites the composers), and S1 (S7-6 uses the usage menu).

## User decisions (2026-11-28)

- Use a border beam when the user clicks into the composer to type. The beam goes around the whole border of the composer.
- Use the primary color if the library allows it; else try the colorful set.
- The beam goes around the border one time per focus, then stops. It does not loop.

## Facts

- The package is `border-beam` (user, 2026-11-28: "just border-beam"). MIT, by the author of `thinking-orbs`, repository `github.com/Jakubantalik/Libraries.dev`.
- `border-beam` 1.4.1: peer dependencies React and React DOM 18 or later, 199 KB unpacked, one maintainer, first release 2026-04-12.
- `<BorderBeam size colorVariant theme strength duration active borderRadius brightness saturation hueRange staticColors>` wraps one child. It reads the `border-radius` of the child.
- `size="md"` is a beam that travels around the full border.
- No prop sets a custom color. `colorVariant` is `colorful` (default), `mono`, `ocean` (blue and purple) or `sunset`.
- `active` fades the beam in and out. It defaults to `true`. `onDeactivate` fires when the fade-out ends.
- `duration` is in seconds ("Animation cycle duration in seconds"); the rotate default is 1.96.
- In the `md` type, the effect layers use `z-index` 1 to 3 and paint over the box (`dist/index.es.js` 1249-1340). Only the isolate block uses `z-index: -1`. The layers use `pointer-events: none`.
- The wrapper has `overflow: hidden`. A menu inside it is clipped, unless it is a `popover` in the top layer, as `Menu.tsx` is.
- `beam-spin` keeps running during the fade-out of 0.5 s (1255-1265).
- The wrapper `[data-beam]` has `data-active` and `data-fading` (2289).
- The readme does not say if a new `active` starts the lap at the top again.
- The rotate types do not stop for `prefers-reduced-motion`; the consumer must do it.
- It needs CSS `@property`. Electron's Chromium has it.

## Behavior

1. Aether adds `border-beam` at the exact version 1.4.1 (no range).
2. The reply composer and the composer of the "New session" page each wrap their box in `<BorderBeam size="md" colorVariant="colorful" theme="dark">`.
3. The beam makes one sweep around the border when the editor of that composer gets the focus:
   - `ComposerBeam` starts with `active` false. It sets `active` true on focus and passes `duration={BEAM_SWEEP_MS / 1000}` (`BEAM_SWEEP_MS` 1800, so 1.8 seconds).
   - At `BEAM_SWEEP_MS - 500` ms, it sets `active` false. The 0.5 s fade-out ends the lap, so the beam makes one lap in all and does not start a second one.
   - A blur during the sweep sets `active` false at once.
   - The next focus, after a blur, starts a new sweep. Focus moves inside the box do not.
   - The library ignores a new `active` during the 0.5 s fade-out (`index.es.js` 2181). A focus during the fade-out waits for `onDeactivate`; then `ComposerBeam` sets `active` true and starts the 1300 ms timer.
   - Spike for the builder: if a new sweep starts from the angle where the last one stopped, accept it. Then the lap starts at another point of the border.
4. With `prefers-reduced-motion: reduce`, the beam is never active. The focus style of the box stays as it is today.
5. The beam does not change the size, the padding or the focus style of the box. It is decorative: no role, no label.
6. The slash and file menus keep the focus in the editor, so they do not change the beam. When the usage menu takes the focus, the beam stops. When the focus comes back to the editor (S1 rule 14), the beam makes no new sweep. Only a focus from outside the composer and its menus starts a sweep.
7. While the beam shows, the existing focus border of the box stays (m1 fix "show the focus only on the box").
8. The beam paints over the box border (`md` layers at `z-index` 1 to 3). `ComposerBeam` wraps only the box. The menus above the composer render outside `[data-beam]`, so `overflow: hidden` of the wrapper does not clip them. S7-5 checks both.

## Screens

Mockup `s7-composer-beam.mockup.html` (a static drawing of the beam):

1. Not focused: the box as today.
2. Focused: the colorful beam on the border.
3. Focused, with the option `ocean` for comparison.
4. Reduced motion: the box with the focus border only.

## Data

- No saved data, no IPC change.

## Interfaces

- `package.json`: `border-beam` 1.4.1 in `dependencies`.
- `src/renderer/src/components/ComposerBeam.tsx` (new): wraps a box, follows the focus inside it, and reads `prefers-reduced-motion`.
- `ReplyComposer.tsx`, `SessionComposer.tsx`: wrap the box.

## Terms

- Code: `ComposerBeam`.

## Error and empty states

| Case | Beam |
|---|---|
| No focus | Off |
| Reduced motion | Off |
| A disabled composer | Off |

## Checks

| Check | Given | When | Then | Test |
| --- | --- | --- | --- | --- |
| C25 to C27 | Brief | | | Acceptance |
| S7-1 | `ComposerBeam`, fake timers | Focus, then `BEAM_SWEEP_MS` passes | `active` true, then false. No second sweep while the focus stays. | Unit (renderer) |
| S7-4 | `ComposerBeam`, fake timers | Focus, blur during the sweep, focus again | `active` false at the blur, then true for one new sweep. | Unit (renderer) |
| S7-5 | The reply composer, focused; then the slash menu and the usage menu open | The test reads `[data-beam]` and the menu boxes | `[data-beam]` has the attribute `data-active` during the lap, then `data-fading`, then neither. Each menu shows whole, not clipped by the wrapper. | Acceptance |
| S7-6 | The usage menu opens from the focused editor, then closes | The focus comes back to the editor | No new sweep starts. | Unit (renderer) |
| S7-2 | `ComposerBeam` with reduced motion | Focus | `active` stays false. | Unit (renderer) |
| S7-3 | The m1 composer tests | — | They pass: the box keeps its role, name and focus style. | Acceptance (regression) |

## Files and dependencies

- `package.json`, `package-lock.json`
- `src/renderer/src/components/ComposerBeam.tsx` (new), `ReplyComposer.tsx`, `SessionComposer.tsx`
- `tests/acceptance/m3-ai-usage/s7/` (new)

## Open choices

1. **The new library.** The advisor decides a library with a free license. Recommendation: accept, pinned at 1.4.1. Impact: a young package with one maintainer; the pin limits the risk. B: a CSS conic gradient of our own in `--fill`. Impact: the primary color, no package, but more work and our own tuning.
2. **The color.** A (recommended, the user's choice): `colorful`. B: `ocean`, the set nearest to the primary purple. C: B of choice 1 for the exact primary. Easy to revert.
3. **When it shows.** Decided by the user, 2026-11-28: one sweep at each focus, then off. The sweep time (1800 ms) is easy to tune.
4. **The strength.** A (recommended): 0.7, so the beam does not compete with the text. B: 1, the default.
