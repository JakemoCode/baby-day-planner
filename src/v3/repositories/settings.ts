/** V3 settings repository. Single doc at `/children/{childId}/settings/current`. */

import {
  getDoc,
  getDocsFromServer,
  limit,
  onSnapshot,
  query,
  setDoc,
  where,
  type Firestore,
} from "firebase/firestore";
import type { Settings } from "../schemas";
import { saveDay } from "./daySave";
import { daysRef, settingsRef } from "./refs";

export async function getSettings(db: Firestore, childId: string): Promise<Settings | null> {
  const snap = await getDoc(settingsRef(db, childId));
  return snap.exists() ? snap.data() : null;
}

/** The last settings saved, until the SDK has them. Not in the page, which can be left first. */
const typed = new WeakMap<Firestore, { childId: string; settings: Settings }>();
type Watcher = { db: Firestore; childId: string; tell: () => void };
const watchers = new Set<Watcher>();

function tellAll(db: Firestore, childId: string) {
  for (const w of watchers) if (w.db === db && w.childId === childId) w.tell();
}

/**
 * A new interval moves every bottle ahead, so the open day's past is fixed under the old one. The
 * SDK does not show a transaction until it hears it back, and the next save writes the whole doc
 * from the screen. So what was typed is shown until then.
 */
export async function saveSettings(
  db: Firestore,
  childId: string,
  settings: Settings,
): Promise<void> {
  const mine = { childId, settings };
  typed.set(db, mine);
  tellAll(db, childId);
  try {
    await saveDay(
      db,
      childId,
      () => activeDayId(db, childId),
      { kind: "settings", settings },
      { offline: async () => ({ sent: setDoc(settingsRef(db, childId), settings) }) },
    );
  } finally {
    void heardBack(db, childId).then(() => {
      if (typed.get(db) !== mine) return;
      typed.delete(db);
      tellAll(db, childId);
    });
  }
}

let asked = Date.now();

/**
 * Resolves once the SDK has heard everything the server has. It brings all its listeners to one
 * moment together, so the answer to a query nobody asked before (it matches no day) means the
 * settings are as new. With no connection it waits for one.
 */
function heardBack(db: Firestore, childId: string): Promise<void> {
  const nothing = query(daysRef(db, childId), where("saveCount", "==", -++asked));
  return new Promise((resolve) => {
    const stop = onSnapshot(
      nothing,
      { includeMetadataChanges: true },
      (snap) => {
        if (snap.metadata.fromCache) return;
        stop();
        resolve();
      },
      () => resolve(),
    );
  });
}

async function activeDayId(db: Firestore, childId: string): Promise<string | undefined> {
  const active = query(daysRef(db, childId), where("status", "==", "active"), limit(1));
  return (await getDocsFromServer(active)).docs[0]?.id;
}

/** What is stored. The day is worked out from it, so a save the server has yet to run the step
 * for is not in it. With no connection there is no step, and it shows at once. */
export function watchSettings(
  db: Firestore,
  childId: string,
  cb: (settings: Settings | null) => void,
): () => void {
  return onSnapshot(settingsRef(db, childId), (snap) => {
    cb(snap.exists() ? snap.data() : null);
  });
}

/** What the Settings page shows: what was typed, until the stored settings have it. */
export function watchTypedSettings(
  db: Firestore,
  childId: string,
  cb: (settings: Settings | null) => void,
): () => void {
  let stored: Settings | null | undefined;
  const tell = () => {
    const last = typed.get(db);
    if (last?.childId === childId) cb(last.settings);
    else if (stored !== undefined) cb(stored);
  };
  const watcher = { db, childId, tell };
  watchers.add(watcher);
  const stop = watchSettings(db, childId, (settings) => {
    stored = settings;
    tell();
  });
  return () => {
    watchers.delete(watcher);
    stop();
  };
}
