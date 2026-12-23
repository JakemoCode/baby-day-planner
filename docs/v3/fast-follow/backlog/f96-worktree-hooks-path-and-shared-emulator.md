# §F96: A worktree install switches off the pre-push hook for other worktrees

**Source**: the 2026-12-23 parallel sessions. Seen once (the F88
session pushed with no hook and ran every step by hand).

**Status**: `pending`

**What**: `package.json` runs `husky` on `prepare`, so `pnpm install`
in any checkout sets the shared `core.hooksPath` to the relative
`.husky/_`. A worktree that has no `.husky/_` of its own then pushes
with no hook. `AGENTS.md` describes the symptom and the repair, and
names running `node_modules/.bin/husky` as the cause, but not
`pnpm install`, which every fresh worktree runs.

Related, same day: pr-grade's first-read agent and one grader ran
`vitest run src/v3` in their proof copies. That includes the
repository tests, which clear the Firestore emulator project every
session shares, and another session's locked run failed with
`PERMISSION_DENIED`.

**Fix direction**: make the cheap path the right one. Either set the
hooks path from the `prepare` script to an absolute path, or drop
`prepare` and document one setup command. For the emulator, give each
proof copy its own emulator project id through an env var that
`firestore-test-utils.ts` reads, so a run outside the lock cannot
touch another session's data.
