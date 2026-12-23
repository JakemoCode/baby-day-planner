# §F78: four screens used font-size tokens that do not exist

Shipped from branch `fix/undefined-font-size-tokens`. The welcome flow, the
invite page, the invite section and the owner names editor now use `--text-sm`,
`--text-base` and `--text-xl`. The invite link field stays at `--text-base`.

No check guards this. A regex scan of the source could be fooled by comments,
strings and escapes, so a real one needs a CSS parser such as `postcss`.
