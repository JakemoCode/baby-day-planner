# §F104: A Tomorrow integration test failed intermittently

Shipped as a test fix. The test could call `discard()` on handlers from before
the edit's snapshot was rendered. `useTomorrowPlanState` then took that older
snapshot for a newer one and dropped the write it was showing. The test failed
when the server answered before the snapshot of the discard arrived.

Nobody sees this after Discard in the app. A dialog stands between the edit and
the discard, so the edit's snapshot is on screen long before. In headless
Chromium the status never went back to "Changes not confirmed", at full speed
or with the CPU slowed six times.
