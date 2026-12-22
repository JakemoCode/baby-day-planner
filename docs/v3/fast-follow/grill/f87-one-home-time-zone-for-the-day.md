# §F87: One home time zone for the family's day

**Source**: PR #339 (rollover), 2026-12-21 and 2026-12-22. Three of its
P2s and one reverted fix share this cause.

**Status**: `pending`, needs a design talk before code.

**What**: every phone works out "today" from its own clock and time
zone, while the open day is shared by the family. When two phones
disagree about the date, the code has to guess: `rolloverToToday`
treats today and today plus one as open, and a new event is saved on
the day shown.

**What it costs today** (all need phones that disagree on the date):

- Parents in two time zones, past midnight for one: a 9:30 PM bottle
  logged by the other is stored on the new day. PR #339 keeps this.
- Storing it on the logging phone's own date instead was tried
  (3573c25) and reverted: a nap logged in that hour replaced a recorded
  nap, and a feed was counted twice in History.
- A phone whose date is two or more days wrong can overwrite a nap or
  keep an older copy of a plan item. Jake accepted both on 2026-12-21.

**Proposed shape**: the child has a home time zone, set once. "Today",
midnight and every minute-of-day come from that zone on every phone.
The today-plus-one allowance and the per-phone routing go, because two
phones can no longer disagree.

**Questions for the talk**: what a travelling parent sees (home time or
local time on the timeline); whether the family ever moves the home
zone for a trip; and whether it goes in `DOMAIN.md` section 2 beside
"past midnight is tomorrow".
