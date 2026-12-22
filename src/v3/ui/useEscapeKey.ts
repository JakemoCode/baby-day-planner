"use client";

import { useEffect, useEffectEvent } from "react";

const stack: Array<() => void> = [];

function handleKeyDown(e: KeyboardEvent) {
  if (e.key === "Escape") stack.at(-1)?.();
}

/** Escape reaches only the most recently opened layer. */
export function useEscapeKey(open: boolean, onEscape: () => void) {
  const fire = useEffectEvent(onEscape);

  useEffect(() => {
    if (!open) return;
    const entry = () => fire();
    if (stack.length === 0) window.addEventListener("keydown", handleKeyDown);
    stack.push(entry);
    return () => {
      stack.splice(stack.indexOf(entry), 1);
      if (stack.length === 0) window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);
}
