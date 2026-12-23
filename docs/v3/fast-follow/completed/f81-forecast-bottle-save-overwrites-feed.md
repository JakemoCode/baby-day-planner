# §F81: saving a forecast bottle could overwrite a different logged feed

Shipped. A feed keeps the doc id of the time it was first logged at, so a
forecast saved onto that time replaced it. The save now takes the next free
`recorded_bottle_t<T>_<n>` when another feed holds the id. `docIdForSave` is the
one rule for it (BOTTLE_SPEC §7).
