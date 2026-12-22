# §F84: Settings has two copies of the draft-until-blur number input

**Source**: grade of PR #336's merge with PR #335, 2026-12-21.

**Status**: `pending`

**What**: `WakeWindowInput` (PR #335) and `OzInput` (PR #336) in
`settings/page.tsx` both hold a `draft` string, show `draft ?? value`,
clear it on blur, and rely on a `value.length` key at the call site to
drop a stale edit. About 15 duplicated lines, and any fix to the draft
rule has to be made twice.

**Fix**: one `DraftNumberInput` that hands the typed text to its caller,
with the floor check and the empty-means-undefined rule left at the call
sites. While there, check the one open guess from that grade: whether a
half-typed value still shows after its section is closed and reopened on
iOS Safari, which may send no blur when the summary is tapped.
