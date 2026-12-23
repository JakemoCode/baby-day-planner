/**
 * V3 TomorrowPlan repository. One doc per (childId, date).
 * Materialized on first user edit only (never on page idle).
 */

import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from "firebase/firestore";
import { tomorrowPlanPath, tomorrowPlansCollectionPath } from "@/lib/firestore/paths";
import { v3TomorrowPlanConverter } from "../firestore/converters";
import { planStatus } from "../lib/tomorrowPlan";
import type { TomorrowPlan, TomorrowPlanContent } from "../schemas";

export function planRef(db: Firestore, childId: string, date: string) {
  return doc(db, tomorrowPlanPath(childId, date)).withConverter(v3TomorrowPlanConverter);
}

/** Whether a plan becomes the day at rollover, whatever edits are pending on it. The only place that decides it. */
export function isPromotable(plan: TomorrowPlan | null | undefined): plan is TomorrowPlan {
  return plan?.status === "confirmed";
}

export async function loadTomorrowPlan(
  db: Firestore,
  childId: string,
  date: string,
): Promise<TomorrowPlan | null> {
  const snap = await getDoc(planRef(db, childId, date));
  return snap.exists() ? snap.data() : null;
}

/** Subscribe to a single TomorrowPlan by (childId, date); delivers null when absent. */
export function watchTomorrowPlan(
  db: Firestore,
  childId: string,
  date: string,
  cb: (plan: TomorrowPlan | null) => void,
): () => void {
  return onSnapshot(planRef(db, childId, date), (snap) => {
    cb(snap.exists() ? snap.data() : null);
  });
}

/** Count of plans after `today` with something left to confirm; reports 0 on error. */
export function watchTomorrowDraftCount(
  db: Firestore,
  childId: string,
  today: string,
  cb: (count: number) => void,
): () => void {
  const plansRef = collection(db, tomorrowPlansCollectionPath(childId)).withConverter(
    v3TomorrowPlanConverter,
  );
  // Today's plan stays stored all day, but no screen shows it.
  return onSnapshot(
    query(plansRef, where("date", ">", today)),
    (snap) => cb(snap.docs.filter((d) => planStatus(d.data()) !== "confirmed").length),
    (err) => {
      console.error("[watchTomorrowDraftCount] subscription error", err);
      cb(0);
    },
  );
}

/** Replace the whole plan. Only Confirm does this; an edit goes through `savePlanEdits`. */
export async function saveTomorrowPlan(
  db: Firestore,
  childId: string,
  plan: TomorrowPlan,
): Promise<void> {
  await setDoc(planRef(db, childId, plan.date), plan);
}

/**
 * Save edits beside whatever is stored. This phone may not know that the other one confirmed a
 * plan, so the write names only its own fields. It also has to work offline, which rules out
 * a transaction.
 */
export async function savePlanEdits(
  db: Firestore,
  childId: string,
  date: string,
  pendingEdits: TomorrowPlanContent,
): Promise<void> {
  await setDoc(
    planRef(db, childId, date),
    { childId, date, pendingEdits },
    { mergeFields: ["childId", "date", "pendingEdits"] },
  );
}

/** Go back to the plan as it was confirmed. */
export async function discardPlanEdits(
  db: Firestore,
  childId: string,
  date: string,
): Promise<void> {
  await updateDoc(planRef(db, childId, date), { pendingEdits: deleteField() });
}

export async function deleteTomorrowPlan(
  db: Firestore,
  childId: string,
  date: string,
): Promise<void> {
  await deleteDoc(planRef(db, childId, date));
}

/**
 * Delete TomorrowPlan docs whose `date` is before `today`. Best-effort;
 * caller logs failures. Plans past their date can never auto-promote.
 */
export async function deleteStaleTomorrowPlans(
  db: Firestore,
  childId: string,
  today: string,
): Promise<number> {
  const plansRef = collection(db, tomorrowPlansCollectionPath(childId)).withConverter(
    v3TomorrowPlanConverter,
  );
  const staleQuery = query(plansRef, where("date", "<", today));
  const snap = await getDocs(staleQuery);
  if (snap.empty) return 0;
  const batch = writeBatch(db);
  for (const d of snap.docs) {
    batch.delete(d.ref);
  }
  await batch.commit();
  return snap.size;
}
