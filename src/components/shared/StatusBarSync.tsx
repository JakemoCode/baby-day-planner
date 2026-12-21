"use client";
// a11y-exempt: renders nothing

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { syncStatusBar } from "@/lib/night/night";

/** Next mounts a fresh theme-color tag, in the day color, on each navigation. */
export function StatusBarSync() {
  const pathname = usePathname();
  useEffect(() => syncStatusBar(), [pathname]);
  return null;
}
