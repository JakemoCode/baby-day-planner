"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { db } from "@/lib/firebase/client";
import { saveSettings, watchSettings } from "../repositories/settings";
import type { Settings } from "../schemas";

export type UseV3SettingsResult = {
  settings: Settings | null;
  loading: boolean;
  /** Shown at once. The form is controlled by `settings`, and the save takes a round trip. */
  save: (next: Settings) => Promise<void>;
};

/** What this phone typed last, shown until the server is no longer behind it. `behind` is every
 * value the phone had before it, so an older save's snapshot is not taken for a change. */
type Typed = { settings: Settings; landed: boolean; behind: string[] };

/** Firestore does not keep the order of a map's keys. */
const textOf = (settings: Settings | null): string =>
  JSON.stringify(settings, (_key, value: unknown) =>
    value !== null && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)))
      : value,
  );

/** Subscribes to the V3 settings doc. Converter applies `normalizeSettingsDoc` on read. */
export function useV3Settings(childId: string): UseV3SettingsResult {
  const [stored, setStored] = useState<Settings | null>(null);
  const [shown, setShown] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const heard = useRef<Settings | null>(null);
  const typed = useRef<Typed | null>(null);

  // A save's answer and its snapshot arrive in either order, so both call this.
  const settle = useCallback(() => {
    const last = typed.current;
    if (!last) return;
    const now = textOf(heard.current);
    const reached = now === textOf(last.settings) && (last.landed || !last.behind.includes(now));
    if (reached) last.behind = [];
    if (!last.landed || last.behind.includes(now)) return;
    typed.current = null;
    setShown(null);
  }, []);

  useEffect(() => {
    // Stale-callback guard: prevents in-flight snapshot from prior childId.
    let active = true;
    const unsub = watchSettings(db, childId, (s) => {
      if (!active) return;
      setStored(s);
      setLoading(false);
      heard.current = s;
      settle();
    });
    return () => {
      active = false;
      unsub();
    };
  }, [childId, settle]);

  const save = useCallback(
    async (next: Settings) => {
      const before = typed.current;
      const behind = before ? [...before.behind, textOf(before.settings)] : [textOf(heard.current)];
      const mine: Typed = { settings: next, landed: false, behind };
      typed.current = mine;
      setShown(next);
      try {
        await saveSettings(db, childId, next);
      } catch (error) {
        if (typed.current === mine) {
          typed.current = null;
          setShown(null);
        }
        throw error;
      }
      mine.landed = true;
      settle();
    },
    [childId, settle],
  );

  return { settings: shown ?? stored, loading, save };
}
