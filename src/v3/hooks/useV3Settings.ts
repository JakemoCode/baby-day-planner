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

/** A typed value, held until its save has landed and a snapshot has been heard since it was typed. */
type Typed = { settings: Settings; landed: boolean; heard: boolean };

// The save's answer and its snapshot travel separately, in either order.
const SNAPSHOT_GRACE_MS = 1000;

/** Subscribes to the V3 settings doc. Converter applies `normalizeSettingsDoc` on read. */
export function useV3Settings(childId: string): UseV3SettingsResult {
  const [stored, setStored] = useState<Settings | null>(null);
  const [typed, setTyped] = useState<Typed | null>(null);
  const [loading, setLoading] = useState(true);
  const latest = useRef<Typed | null>(null);

  const release = useCallback((held: Typed) => {
    if (!held.landed || !held.heard) return;
    setTimeout(() => setTyped((now) => (now === held ? null : now)), SNAPSHOT_GRACE_MS);
  }, []);

  useEffect(() => {
    // Stale-callback guard: prevents in-flight snapshot from prior childId.
    let active = true;
    const unsub = watchSettings(db, childId, (s) => {
      if (!active) return;
      setStored(s);
      setLoading(false);
      const held = latest.current;
      if (!held) return;
      held.heard = true;
      release(held);
    });
    return () => {
      active = false;
      unsub();
    };
  }, [childId, release]);

  const settings = typed?.settings ?? stored;
  const save = useCallback(
    async (next: Settings) => {
      const held: Typed = { settings: next, landed: false, heard: false };
      latest.current = held;
      setTyped(held);
      try {
        await saveSettings(db, childId, next, settings);
      } catch (error) {
        setTyped((now) => (now === held ? null : now));
        throw error;
      }
      held.landed = true;
      release(held);
    },
    [childId, settings, release],
  );

  return { settings, loading, save };
}
