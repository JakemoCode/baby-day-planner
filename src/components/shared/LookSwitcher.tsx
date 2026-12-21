"use client";

import { usePathname } from "next/navigation";
import { useEffect, useId, useState, useSyncExternalStore } from "react";
import {
  LOOKS,
  getLookSnapshot,
  getServerLookSnapshot,
  setLook,
  setNight,
  subscribeLook,
  syncStatusBar,
} from "@/lib/look/look";
import styles from "./LookSwitcher.module.css";

/** Preview control for comparing looks. Comes out once one look is chosen. */
export function LookSwitcher() {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const [look, mode] = useSyncExternalStore(
    subscribeLook,
    getLookSnapshot,
    getServerLookSnapshot,
  ).split(":");
  const night = mode === "night";

  // Next mounts a fresh theme-color tag, in the shipped color, on each navigation.
  const pathname = usePathname();
  useEffect(() => syncStatusBar(), [pathname]);

  return (
    <div
      className={styles.switcher}
      onKeyDown={(event) => {
        if (event.key === "Escape") setOpen(false);
      }}
    >
      {open && (
        <div id={panelId} className={styles.panel}>
          <fieldset className={styles.looks}>
            <legend className={styles.legend}>Look</legend>
            {LOOKS.map((option) => (
              <label key={option.id} className={styles.option}>
                <input
                  className={styles.radio}
                  type="radio"
                  name={`${panelId}-look`}
                  checked={look === option.id}
                  onChange={() => setLook(option.id)}
                />
                <span className={styles.optionName}>{option.name}</span>
              </label>
            ))}
          </fieldset>
          <label className={styles.night}>
            <span>Night</span>
            <input
              className={styles.nightInput}
              type="checkbox"
              role="switch"
              checked={night}
              onChange={(event) => setNight(event.target.checked)}
            />
          </label>
        </div>
      )}
      <button
        type="button"
        className={styles.toggle}
        aria-label="Change look"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((was) => !was)}
      >
        <svg viewBox="0 0 24 24" className={styles.icon} aria-hidden="true">
          <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.75" />
          <path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" />
        </svg>
      </button>
    </div>
  );
}
