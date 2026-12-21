// Copy a real project's `children/**` tree into the local Firestore emulator,
// so a dev server shows real history without touching production.
//
//   firebase emulators:start --only auth,firestore --project baby-day-planner-local
//   node scripts/copy-prod-to-emulator.mjs --project <real-project-id>
//
// Production is only read. Auth comes from the Firebase CLI's own login
// (`firebase login`), through its token refresh. That reaches into
// firebase-tools internals, so a CLI upgrade can break it.
//
// After copying, every user doc already in the emulator gets the copied child
// ids put first in `childIds` (most days first), so the account you signed in
// with on the emulator opens the real child. Sign in on the emulator before running this,
// or rerun it afterwards. An emulator restart wipes the copy.

import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { join } from "node:path";

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};

const SOURCE_PROJECT = flag("project");
const EMULATOR_PROJECT = flag("emulator-project", "baby-day-planner-local");
const EMULATOR_HOST = flag("emulator-host", "localhost:8080");
if (!SOURCE_PROJECT) {
  console.error("usage: node scripts/copy-prod-to-emulator.mjs --project <real-project-id>");
  process.exit(2);
}
if (SOURCE_PROJECT === EMULATOR_PROJECT) {
  console.error("--project must be the real project, not the emulator project");
  process.exit(2);
}

const PROD = "https://firestore.googleapis.com/v1";
const EMU = `http://${EMULATOR_HOST}/v1`;
const prodRoot = `projects/${SOURCE_PROJECT}/databases/(default)/documents`;
const emuRoot = `projects/${EMULATOR_PROJECT}/databases/(default)/documents`;

async function accessToken() {
  const globalRoot = execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim();
  const require = createRequire(import.meta.url);
  const auth = require(join(globalRoot, "firebase-tools/lib/auth.js"));
  const account = auth.getGlobalDefaultAccount();
  if (!account) throw new Error("Firebase CLI is not logged in. Run `firebase login`.");
  const tokens = await auth.getAccessToken(account.tokens.refresh_token, [
    "https://www.googleapis.com/auth/cloud-platform",
  ]);
  return tokens.access_token;
}

async function call(url, init, what) {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`${what} failed: ${res.status} ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

async function main() {
  const token = await accessToken();
  const prodHeaders = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const emuHeaders = { Authorization: "Bearer owner", "Content-Type": "application/json" };

  async function listDocs(collectionPath) {
    const docs = [];
    let pageToken;
    do {
      const url = new URL(`${PROD}/${prodRoot}/${collectionPath}`);
      url.searchParams.set("pageSize", "300");
      if (pageToken) url.searchParams.set("pageToken", pageToken);
      const page = await call(url, { headers: prodHeaders }, `list ${collectionPath}`);
      docs.push(...(page.documents ?? []));
      pageToken = page.nextPageToken;
    } while (pageToken);
    return docs;
  }

  async function listCollectionIds(docPath) {
    const ids = [];
    let pageToken;
    do {
      const page = await call(
        `${PROD}/${prodRoot}/${docPath}:listCollectionIds`,
        {
          method: "POST",
          headers: prodHeaders,
          body: JSON.stringify({ pageSize: 100, ...(pageToken ? { pageToken } : {}) }),
        },
        `list collections of ${docPath}`,
      );
      ids.push(...(page.collectionIds ?? []));
      pageToken = page.nextPageToken;
    } while (pageToken);
    return ids;
  }

  const relative = (name) => name.slice(name.indexOf("/documents/") + "/documents/".length);

  // Breadth-first walk with a small worker pool: one list per collection.
  const collected = [];
  const queue = ["children"];
  let active = 0;
  await new Promise((resolve, reject) => {
    const pump = () => {
      if (queue.length === 0 && active === 0) return resolve();
      while (active < 8 && queue.length > 0) {
        const collectionPath = queue.shift();
        active += 1;
        (async () => {
          const docs = await listDocs(collectionPath);
          collected.push(...docs);
          for (const doc of docs) {
            const docPath = relative(doc.name);
            for (const id of await listCollectionIds(docPath)) queue.push(`${docPath}/${id}`);
          }
        })()
          .then(() => {
            active -= 1;
            pump();
          })
          .catch(reject);
      }
    };
    pump();
  });

  // The app opens the first id in `childIds`, so the child with the most days leads.
  const dayCount = (childId) =>
    collected.filter((doc) => relative(doc.name).startsWith(`children/${childId}/days/`)).length;
  const childIds = collected
    .map((doc) => relative(doc.name))
    .filter((path) => path.split("/").length === 2)
    .map((path) => path.split("/")[1])
    .sort((a, b) => dayCount(b) - dayCount(a));
  if (childIds.length === 0) throw new Error(`No children found in ${SOURCE_PROJECT}.`);

  for (let i = 0; i < collected.length; i += 400) {
    const writes = collected.slice(i, i + 400).map((doc) => ({
      update: { name: `${emuRoot}/${relative(doc.name)}`, fields: doc.fields ?? {} },
    }));
    await call(
      `${EMU}/${emuRoot}:commit`,
      { method: "POST", headers: emuHeaders, body: JSON.stringify({ writes }) },
      "emulator write",
    );
  }

  const users = await call(`${EMU}/${emuRoot}/users?pageSize=100`, { headers: emuHeaders }, "list");
  const userDocs = users.documents ?? [];
  for (const user of userDocs) {
    const existing = (user.fields?.childIds?.arrayValue?.values ?? []).map((v) => v.stringValue);
    const merged = [...childIds, ...existing.filter((id) => !childIds.includes(id))];
    await call(
      `${EMU}/${emuRoot}:commit`,
      {
        method: "POST",
        headers: emuHeaders,
        body: JSON.stringify({
          writes: [
            {
              update: {
                name: user.name,
                fields: {
                  childIds: { arrayValue: { values: merged.map((id) => ({ stringValue: id })) } },
                },
              },
              updateMask: { fieldPaths: ["childIds"] },
            },
          ],
        }),
      },
      "link user",
    );
  }

  const days = collected.filter((d) => /\/days\/[^/]+$/.test(d.name)).length;
  const events = collected.filter((d) => /\/events\/[^/]+$/.test(d.name)).length;
  console.log(
    `Copied ${collected.length} docs (${childIds.length} child, ${days} days, ${events} events).`,
  );
  console.log(
    userDocs.length > 0
      ? `Linked ${userDocs.length} emulator user(s) to the copied child. Reload the app.`
      : "No emulator users yet: sign in on the emulator, then rerun this script.",
  );
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
