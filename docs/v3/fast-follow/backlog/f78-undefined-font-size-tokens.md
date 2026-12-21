# §F78 — Four screens use font-size tokens that do not exist

**Source**: undefined-token sweep on PR #325, 2026-12-21. Pre-existing.

**Status**: `pending`

**What**: `welcome/page.module.css`, `invite/[token]/page.module.css`,
`InviteCoParentSection.module.css` and `OwnersConfigEditor.module.css`
use `--font-size-sm`, `--font-size-md` and `--font-size-xl`. The tokens
are named `--text-sm`, `--text-base` and `--text-xl`, so those rules do
nothing and the text renders at the inherited size.

**Fix**: rename to the real tokens and look at all four screens, because
sizes will visibly change. Consider a check that fails on a `var()` with
no definition.

**Why fast-follow**: the screens are readable as they are, and the fix
changes how they look.
