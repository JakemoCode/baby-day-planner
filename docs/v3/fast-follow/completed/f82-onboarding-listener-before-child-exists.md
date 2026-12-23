# §F82: onboarding listened to the child before it existed

Shipped. The listener was `useV3Child`, mounted by the welcome layout. Firestore
echoes onboarding's batch locally before sending it, so the new user doc named a
child the server did not have, and the rules denied the read. `watchUser` now
waits for the server's ack, so no child id reaches the app before the child
exists.
