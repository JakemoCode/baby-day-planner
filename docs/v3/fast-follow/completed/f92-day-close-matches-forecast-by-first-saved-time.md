# §F92: Day close could put one feed in History twice

Shipped in "Bottles: fix the past" (BOTTLE_SPEC §4). Closing a day uses the same step as
every save, so History holds the bottles the screen showed. Before, the
10:10 logged at 10:20 and corrected to 12:00 was in History twice.
History days already written are not repaired.
