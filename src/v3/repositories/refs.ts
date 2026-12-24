/** Typed references to the docs of an open day. */

import { collection, doc, type Firestore } from "firebase/firestore";
import {
  dayPath,
  daysCollectionPath,
  eventPath,
  eventsCollectionPath,
  settingsPath,
} from "@/lib/firestore/paths";
import { v3DayConverter, v3EventConverter, v3SettingsConverter } from "../firestore/converters";

export function dayRef(db: Firestore, childId: string, dayId: string) {
  return doc(db, dayPath(childId, dayId)).withConverter(v3DayConverter);
}

export function daysRef(db: Firestore, childId: string) {
  return collection(db, daysCollectionPath(childId)).withConverter(v3DayConverter);
}

export function eventRef(db: Firestore, childId: string, dayId: string, eventId: string) {
  return doc(db, eventPath(childId, dayId, eventId)).withConverter(v3EventConverter);
}

export function eventsRef(db: Firestore, childId: string, dayId: string) {
  return collection(db, eventsCollectionPath(childId, dayId)).withConverter(v3EventConverter);
}

export function settingsRef(db: Firestore, childId: string) {
  return doc(db, settingsPath(childId)).withConverter(v3SettingsConverter);
}
