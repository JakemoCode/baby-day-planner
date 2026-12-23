# §F78: four screens used font-size tokens that do not exist

Shipped from branch `fix/undefined-font-size-tokens`. The welcome flow, the
invite page, the invite section and the owner names editor now use `--text-sm`,
`--text-base` and `--text-xl`. `src/styles/tokens.test.ts` fails on any `var()`
in `src/` that nothing declares.
