# §F98: Clearing a Settings number field saves 0

**Source**: the Settings session (PR #350, PR #352), 2026-12-23.
Pre-existing.

**Status**: `pending`

**What**: select a number field in Settings, delete its contents and
tap away. `Number("")` is 0, and `NumberRow` (`settings/page.tsx:388`)
saves it. That covers the twelve plain number rows. Wake windows, the
rule interval and the two duration fields are protected by a floor or
treat empty as "use the default".

**What a parent sees**: a bottle interval or nap length of 0, and a
forecast that bunches up or disappears until the field is fixed.

**Fix direction**: in `NumberRow`, treat empty as "no change" and let
blur restore the stored value. One test per row. Also left from the same grade: a stored event whose end is
before its start reads as equal to it (`eventDefaults.ts`), and
`docs/COMPONENT_INVENTORY.md` lists only one Settings component.
