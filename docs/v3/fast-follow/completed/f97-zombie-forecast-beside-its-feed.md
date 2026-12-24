# §F97: A passed forecast bottle stayed beside the feed that replaced it

Shipped in "Bottles: fix the past" (BOTTLE_SPEC §4). Jake's "zombie bottles that repopulate
after being deleted" (2026-12-23). Editing a passed forecast now moves
it, every bottle that has passed can be deleted, and a deleted one never
returns. A bottle added with + no longer replaces a passed forecast, on
Jake's decision (`BOTTLE_IDENTITY_SCOPE.md` §8).

Not closed until later PRs of the same work:

- Pumps do not have the step yet (PR B), nor does the dashboard show
  "No activity soon" (PR B, F89).
- The engine still reads the old `realizedForecast` tag (PR C).
- A phone with no connection saves without the step, so a forecast that
  passed meanwhile can still shift.
