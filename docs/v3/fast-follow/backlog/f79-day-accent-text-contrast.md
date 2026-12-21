# §F79 — Three accent-colored labels are too faint by day

**Source**: PR #325 grade, 2026-12-21. Pre-existing; Night mode passes.

**Status**: `pending`

**What**: contrast on `--color-surface` in the day palette, against a
minimum of 4.5:1 (3:1 for the stepper, which is large text):

- "now" on the Next event card (`NextEventCard.module.css` `.deltaNow`):
  3.9:1. It was 3.2:1 before Oat.
- The "ended now" button (`EventEditDrawer.module.css` `.nowEnd`): 3.0:1.
- The minus stepper (`EventEditDrawer.module.css` `.stepMinus`): 2.7:1.

**Fix**: darker day text colors for these three. `--color-mauve` and
`--color-owner-parent-2` are also owner colors on the timeline, so add
text tokens and leave those alone.

**Why fast-follow**: none of it is new, and each fix picks a new color.
