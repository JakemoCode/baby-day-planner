# §F103: Settings leftovers from F98

**Source**: the F98 session (PR #362), 2026-12-23. None of these was
changed there.

**Status**: pending.

1. **Emptying an interval rule's minutes saves 1 minute.** Settings,
   Bottles, "Amount → interval rules": clear the minutes of a rule and
   tap away. `BottleIntervalRulesRow`
   (`src/app/(signed-in-with-child)/settings/page.tsx`) saves 1. The F98
   note called this row protected; it is not one of the twelve plain
   rows PR #362 fixed. Not reproduced by this session: the F98 session
   reported it.
2. **A stored 0 is not repaired in three fields**: `napDurationMax`,
   `napDurationMin` and `minBottleIntervalMinutes`. PR #362 repairs five
   others on read and waives these in its body.
3. **An event whose end is before its start reads as equal to it**
   (`src/v3/firestore/eventDefaults.ts`).
4. `docs/COMPONENT_INVENTORY.md` lists one Settings component.

The case PR #362's grade left open (two parents on one field, an
abandoned edit restoring the old value over the other's new one) is on
F11, which removes the cause.
