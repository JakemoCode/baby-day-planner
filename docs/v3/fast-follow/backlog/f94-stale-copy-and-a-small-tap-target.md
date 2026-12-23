# §F94: Stale copy in three places and one small tap target

**Source**: the triage and F78 sessions, 2026-12-23. Pre-existing.

**Status**: `pending`

**What**:

- Settings, Dream feed help text (`settings/page.tsx:232`) says the
  dream feed "counts toward bottles per day". PR #305 removed that
  setting.
- The sync icon's label reads "Offline · tap to retry" and "Synced ...
  · tap to refresh" (`src/components/shared/SyncStatusIcon.tsx:34,41`).
  Tapping does nothing, because `AppShell` passes no `onRefresh`. F49
  owns the icon's behavior; the label is wrong today either way.
- Welcome step 3 copy (`welcome/page.tsx:270`) has an em dash.
- "Generate a different link" in `InviteCoParentSection` is 36px tall,
  under the 44px tap target.

**Fix**: copy edits and one min-height. One small PR.
