# §F93: A wake window could be drawn across a logged nap in a later slot

Shipped. The sleep cascade now meets logged naps in clock order instead of
slot order, and a forecast nap gives way when its wake window would run past
the next logged nap (ENGINE_SPEC R3.1). Before, a nap logged in a slot that
disagreed with the clock could have an "awake" band drawn over it on the
Timeline, with or without a logged bedtime.

Left open, none of them changed here:

- Two overlapping logged naps that end in the same minute, one of them
  short, can take the short-nap cut (10 minutes).
- No forecast bedtime is emitted if a slot number passes 48.
- R3.7 does not say that a nap ended before wake takes no cut.
