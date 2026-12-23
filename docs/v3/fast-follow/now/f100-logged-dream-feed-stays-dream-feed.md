# §F100: A logged dream feed stays "Dream Feed" after bedtime moves past it

**Source**: Jake, 2026-12-23: "if I add a post-bedtime bottle, it gets
labeled "dream feed" but then if I change bedtime to after that bottle,
it retains the "dream feed" label". Narrowed by the session that
shipped PR #359.

**Status**: reproduced, not fixed. It goes with the bottle work
(`docs/v3/BOTTLE_IDENTITY_SCOPE.md`, PR #356), not a patch of its own.

**Decided, Jake 2026-12-23**: it should not keep the label. `DOMAIN.md`
section 5 now says a bottle before bedtime is an ordinary bottle.

**What**: dream feed on. Tap the forecast Dream Feed, "Log now" (or
change its time), Save. Then move bedtime to after it. The bottle still
reads "Dream Feed". A bottle added with + does not do this: it relabels
correctly when bedtime moves.

What else is wrong once bedtime is later than that bottle:

- It stays out of the bottle chain and the numbering. In the proof a
  forecast Bottle 5 sits 10 minutes after it.
- No new dream feed is forecast after the new bedtime.
- A later bottle added with + also reads "Dream Feed", so the day shows
  two.
- History stores and shows it as "Dream Feed".

**Cause**: the forecast dream feed is saved under the key `bottle_dream`
(`DREAM_FEED_EVENT_KEY`, `src/v3/lib/eventConventions.ts:18`), and
`isDreamFeed` reads that key. Once saved, the bottle is the dream feed
by identity, wherever bedtime goes. The render label is not the cause:
`applyDreamFeedLabel` relabels an ordinary bottle correctly, and
PR #359 stopped the label being stored.

**Not part of this**: History has no render pass, so a stored
"Bottle N" label can be out of date there. That was already so before
PR #359.

**Proof**: beside this note, both red on main.
`f100-proof-label-sticks.test.tsx.txt` and
`f100-proof-two-chips.test.tsx.txt`. Each runs from `src/v3/__tests__/`
with the `.txt` dropped.
