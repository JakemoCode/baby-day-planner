import type { Event } from "../schemas";
import { annotationTime } from "./annotationTime";

/**
 * Collapse events sharing `(type, eventKey)`, the orphans that inconsistent write-path id conventions leave.
 * Most-recent annotation wins; stable id tie-break. Projections pass through (deterministic, but deduped defensively).
 * Bottles are exempt: their identity is the doc id (ADR-0007), and clients compute
 * `bottle_N` from their own view, so two real feeds can share a key.
 */
export function dedupBySlotKey(events: Event[]): Event[] {
  const winnerByKey = new Map<string, Event>();
  const positionalKeys: string[] = [];
  for (let i = 0; i < events.length; i++) {
    const e = events[i]!;
    const key = e.eventKey && e.type !== "bottle" ? `${e.type}:${e.eventKey}` : `::no-key::${i}`;
    const incumbent = winnerByKey.get(key);
    if (!incumbent) {
      winnerByKey.set(key, e);
      positionalKeys.push(key);
      continue;
    }
    if (annotationTime(e) > annotationTime(incumbent)) {
      winnerByKey.set(key, e);
    } else if (annotationTime(e) === annotationTime(incumbent) && e.id < incumbent.id) {
      winnerByKey.set(key, e);
    }
  }
  return positionalKeys.map((k) => winnerByKey.get(k)!);
}
