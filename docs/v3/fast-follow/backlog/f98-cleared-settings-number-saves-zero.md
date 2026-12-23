# §F98: Clearing a Settings number field saves 0

**Source**: the Settings session (PR #350, PR #352), 2026-12-23.
Pre-existing.

**Status**: `pending`

**What**: select a minute field in Settings, delete its contents and
tap away. `Number("")` is 0, so 0 is saved. The wake-window fields
are protected by their floor; the other minute fields are not.

**What a parent sees**: a bottle interval or nap length of 0, and a
forecast that bunches up or disappears until the field is fixed.

**Fix direction**: treat empty as "no change" on blur and restore the
stored value, in `DraftNumberInput`'s callers. One test per field
family. Also left from the same grade: a stored event whose end is
before its start reads as equal to it (`eventDefaults.ts`), and
`docs/COMPONENT_INVENTORY.md` lists only one Settings component.
