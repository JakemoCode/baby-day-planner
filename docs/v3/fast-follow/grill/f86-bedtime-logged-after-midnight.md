# §F86: A bedtime first logged after midnight empties today

**Source**: PR #339 (rollover), 2026-12-21. Known and accepted as rare
(DATA_MODEL R14.4). Jake, 2026-12-21: "The chances of us logging or
changing a bedtime after midnight are slim to none."

**Status**: `pending`, needs a design talk before code.

**What**: a bedtime logged at 00:20 is stored on today and read as
tonight's bedtime, so today shows no naps or bottles until that bedtime
is deleted or its time is changed.

**What changed**: "End overnight sleep" on the dashboard used to be the
way out, and PR #339 removes that button (wake time is now the Timeline
"Woke" card). After PR #339 the only way out is deleting the bedtime or
editing its time.

**Question for the talk**: should a bedtime whose start is in the small
hours belong to the night before? That is a domain statement and goes in
`DOMAIN.md` first.
