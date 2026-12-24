# Bottle identity spike

The throwaway spike behind `docs/v3/BOTTLE_IDENTITY_SCOPE.md`, kept so the
build can start from what was tested. Nothing here is built or run by CI:
every file ends in `.txt`.

| File | What it is |
|---|---|
| `spike.patch.txt` | The spike's changes to `src/v3`, as a diff against the copy the session worked in. It has no database code: the sweeps simulate Firestore in memory. |
| `sweep.test.ts.txt` | The random sweep: 10,000 simulated days, up to 5 actions each, checked after every action. |
| `cases.test.ts.txt` | The named cases from sections 3 and 8 of the scope doc. |
| `delete_cases.test.ts.txt` | What a delete does to the bottles ahead (section 4's table). |
| `fork.test.ts.txt` | Jake's test: a 10:00 added with +, the 10:10 deleted, then reload, later saves, bedtime changes and day close. |
| `holds.test.ts.txt` | Wake-time cases, naps holding a bottle back, two phones, and a phone with no connection. |
| `grader-tests/` | The failing tests each grading round wrote against the design, by round. |

The base of the patch is not pinned. The scope doc says the spike was
built on PR #353, the session later reported main at c58fe79, and the
patch's base copy already holds a `fixPast.ts`. So read the patch for the
shape of the change and port it by hand. It may not apply cleanly. The
tests import from `src/v3` and were run from `src/v3/__tests__/` with the
`.txt` dropped. The scope doc's counts came from these files.
