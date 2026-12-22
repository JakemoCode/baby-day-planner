# §F77: drawer self-match by eventKey skipped a recorded bottle

Shipped on branch `fix/drawer-isself-doc-id`. The drawer now treats a recorded
event as the one being edited only when it sits at the doc id the save will write
(`recordedIdForEvent`) and shares its eventKey, so a different recorded bottle
with the same key is checked for the ten-minute gap again.
