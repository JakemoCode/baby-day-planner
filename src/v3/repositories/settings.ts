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

/** A new interval moves every bottle ahead, so the open day's past is fixed under the old one. */
export function saveSettings(db: Firestore, childId: string, settings: Settings): Promise<void> {
  return saveDay(
    db,
    childId,
    () => activeDayId(db, childId),
    { kind: "settings", settings },
    { offline: async () => ({ sent: setDoc(settingsRef(db, childId), settings) }) },
  );
}

async function activeDayId(db: Firestore, childId: string): Promise<string | undefined> {
  const active = query(daysRef(db, childId), where("status", "==", "active"), limit(1));
  return (await getDocsFromServer(active)).docs[0]?.id;
}

export function watchSettings(
  db: Firestore,
  childId: string,
  cb: (settings: Settings | null) => void,
): () => void {
  return onSnapshot(settingsRef(db, childId), (snap) => {
    cb(snap.exists() ? snap.data() : null);
  });
}
