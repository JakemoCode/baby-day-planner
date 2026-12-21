"use client";
// a11y-exempt: renders nothing

import { useEffect } from "react";
import { syncStatusBar } from "@/lib/night/night";

/**
 * Next mounts a fresh theme-color tag, in the day color, on navigation. That
 * includes query-only ones, so this watches the tags and not the route.
 */
export function StatusBarSync() {
  useEffect(() => {
    syncStatusBar();
    const observer = new MutationObserver(syncStatusBar);
    observer.observe(document.head, { childList: true });
    return () => observer.disconnect();
  }, []);
  return null;
}
