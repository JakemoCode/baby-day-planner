# §F95: CONTEXT.md and `lifecycle.ts` disagreed about a logged time moved ahead

Shipped with "Bottles: fix the past". The code was right: a stored event
set for later stays `recorded`, and every screen draws it as planned
until its time. `CONTEXT.md` says so now ("happened-fact").
