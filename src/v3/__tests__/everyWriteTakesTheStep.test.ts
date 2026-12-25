/**
 * A write that can move a bottle and skips `saveDay` is how a deleted bottle returns
 * (BOTTLE_IDENTITY_SCOPE.md §6). This lists every raw write in the app. A new one fails here:
 * send it through `saveDay`, or add it below with the reason it cannot move a bottle.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const RAW_WRITE =
  /\b(?:(?:setDoc|updateDoc|deleteDoc|addDoc|writeBatch|runTransaction)\(|(?:tx|transaction|batch|b)\s*\.(?:set|update|delete)\(|\w+\s*\.(?:set|update|delete)\(\s*(?:[^\s,()]*[rR]ef\b|doc\())/g;

const ALLOWED: Record<string, [writes: number, why: string]> = {
  "app/(signed-in-no-child)/welcome/page.tsx": [5, "creates the child, before any day exists"],
  "v3/repositories/children.ts": [1, "the child's own doc"],
  "v3/repositories/daySave.ts": [7, "the step itself"],
  "v3/repositories/days.ts": [
    11,
    "opens, plans and closes days, owners, last night's end, and skips with no connection",
  ],
  "v3/repositories/events.ts": [6, "saves with no connection (section 4)"],
  "v3/repositories/invites.ts": [5, "invites"],
  "v3/repositories/settings.ts": [1, "settings with no connection (section 4)"],
  "v3/repositories/templates.ts": [2, "who owns what, never a time"],
  "v3/repositories/tomorrowPlans.ts": [6, "tomorrow, which is not open yet"],
  "v3/repositories/users.ts": [2, "accounts"],
};

const SRC = join(process.cwd(), "src");

it("every write to a day goes through the step, or is listed with a reason", () => {
  const found: Record<string, number> = {};
  for (const file of readdirSync(SRC, { recursive: true, encoding: "utf8" })) {
    if (!/\.tsx?$/.test(file) || /\.test\.|__tests__|test-utils/.test(file)) continue;
    const writes = readFileSync(join(SRC, file), "utf8").match(RAW_WRITE);
    if (writes) found[file] = writes.length;
  }
  expect(found).toEqual(
    Object.fromEntries(Object.entries(ALLOWED).map(([file, [writes]]) => [file, writes])),
  );
});
