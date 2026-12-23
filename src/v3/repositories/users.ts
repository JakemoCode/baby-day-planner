/**
 * V3 User repository. One doc per auth user at `users/{uid}`.
 * Empty `childIds` means signed in but not yet onboarded.
 */

import {
  arrayUnion,
  doc,
  getDoc,
  onSnapshot,
  setDoc,
  updateDoc,
  type Firestore,
} from "firebase/firestore";
import { userPath } from "@/lib/firestore/paths";
import { v3UserConverter } from "../firestore/converters";
import type { User } from "../schemas";

function userRef(db: Firestore, uid: string) {
  return doc(db, userPath(uid)).withConverter(v3UserConverter);
}

export async function loadUser(db: Firestore, uid: string): Promise<User | null> {
  const snap = await getDoc(userRef(db, uid));
  return snap.exists() ? snap.data() : null;
}

export async function createUser(db: Firestore, user: User): Promise<void> {
  await setDoc(userRef(db, user.uid), user);
}

export async function addChildToUser(db: Firestore, uid: string, childId: string): Promise<void> {
  await updateDoc(userRef(db, uid), { childIds: arrayUnion(childId) });
}

/**
 * Onboarding's local echo names a child the server does not have yet, and the
 * rules deny a listener on it. The ack that follows changes only metadata.
 */
export function watchUser(db: Firestore, uid: string, cb: (user: User | null) => void): () => void {
  return onSnapshot(userRef(db, uid), { includeMetadataChanges: true }, (snap) => {
    if (snap.metadata.hasPendingWrites) return;
    cb(snap.exists() ? snap.data() : null);
  });
}
