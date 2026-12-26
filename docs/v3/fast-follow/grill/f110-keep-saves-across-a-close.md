# §F110: Should a save survive closing the app

**Source**: the slow-connection runs after PR #367, 2026-12-24.

**Status**: needs Jake. Not urgent: no lost save has been reported.

**What happens today**: a save that has not reached the server when the
app is closed is lost. At 2 s latency that window is 5 to 9 seconds
after the tap. A locked phone is fine: it finishes when unlocked. This
was true before PR #367 as well.

**Why**: Firestore here uses its default memory cache
(`getFirestore` with no persistence), so its queue of unsent writes dies
with the page.

**The decision**: turning on Firestore's on-disk cache keeps plain
writes across a close. It also changes what a phone shows when it opens
with no connection, which has not been looked at, and it does not
help the saves that fix the past, because a transaction is never queued.
So it would cover a + bottle or "End nap" on a day with nothing to fix,
and not an edit or delete of a passed bottle.
