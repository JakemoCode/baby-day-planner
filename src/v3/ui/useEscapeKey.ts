"use client";

import { useEffect, useEffectEvent } from "react";

const stack: Array<() => void> = [];

function handleKeyDown(e: KeyboardEvent) {
  // A held key repeats, and each repeat would close the next layer down.
  if (e.key === "Escape" && !e.repeat) stack.at(-1)?.();
}

/** Escape reaches only the most recently opened layer. A layer nested in another must open
 * after it: in one commit the child's effect runs first and the parent would land on top. */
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
