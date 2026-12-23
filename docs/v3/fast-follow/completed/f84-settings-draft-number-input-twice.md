# §F84: Settings had two copies of the draft-until-blur number input

Shipped. `DraftNumberInput` holds the typed text until blur; the floor check and
the empty-means-undefined rule stay with its callers. The iOS guess did not
reproduce: tapping a section summary blurs the input in Playwright's Chromium and
WebKit, so a half-typed value is dropped. Not checked on a real iPhone.
