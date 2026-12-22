"use client";

import { useEffect, useId, useState } from "react";
import type { TimeMin } from "@/v3/schemas";
import { formatHM24, parseHM24 } from "@/v3/ui/time";
import styles from "./EventEditDrawer.module.css";

export type EditWakeTimeDrawerProps = {
  /** Captured on mount, so mount this only while the drawer is open. */
  wakeTime: TimeMin;
  /** The parent unmounts the drawer on success. A rejection keeps it open to retry. */
  onSave: (time: TimeMin) => Promise<void>;
  onCancel: () => void;
};

/**
 * Edits when the baby woke up. Looks like EventEditDrawerV3, but the wake time
 * lives on the Day, not in an event, so it cannot go through that drawer.
 */
export function EditWakeTimeDrawer({ wakeTime, onSave, onCancel }: EditWakeTimeDrawerProps) {
  const [value, setValue] = useState(formatHM24(wakeTime));
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const titleId = useId();
  const inputId = useId();
  const time = parseHM24(value);

  // A save cannot be called back, so closing mid-save would look like a cancel that worked.
  useEffect(() => {
    if (saving) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [saving, onCancel]);

  const save = async () => {
    if (time === undefined) return;
    setSaving(true);
    setFailed(false);
    try {
      await onSave(time);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className={styles.backdrop}
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onCancel();
      }}
    >
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className={styles.drawer}>
        <span className={styles.handle} aria-hidden="true" />
        <h2 id={titleId} className={styles.title}>
          Edit wake-up
        </h2>
        <form
          className={styles.form}
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div className={styles.field}>
            <label className={styles.label} htmlFor={inputId}>
              Wake time
            </label>
            <input
              id={inputId}
              type="time"
              className={styles.input}
              value={value}
              disabled={saving}
              onChange={(e) => setValue(e.target.value)}
            />
          </div>
          {failed && (
            <p className={styles.error} role="alert">
              That didn&apos;t save. Check your connection and try again.
            </p>
          )}
          <div className={styles.actions}>
            <button type="button" className={styles.cancel} onClick={onCancel} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className={styles.save} disabled={time === undefined || saving}>
              Save
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
