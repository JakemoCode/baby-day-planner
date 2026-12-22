"use client";

import { useEffect, useEffectEvent, useState } from "react";

type Layer = { renderOrder: number; opening: boolean; fire: () => void };

const stack: Layer[] = [];
let renders = 0;

function handleKeyDown(e: KeyboardEvent) {
  // A held key repeats, and each repeat would close the next layer down.
  if (e.key === "Escape" && !e.repeat) stack.at(-1)?.fire();
}

/** Escape reaches only the most recently opened layer. */
export function useEscapeKey(open: boolean, onEscape: () => void) {
  const fire = useEffectEvent(onEscape);
  const [renderOrder] = useState(() => renders++);

  useEffect(() => {
    if (!open) return;
    const layer: Layer = { renderOrder, opening: true, fire: () => fire() };
    // One commit runs a child's effect before its parent's, though the parent rendered first.
    let at = stack.length;
    while (at > 0 && stack[at - 1]!.opening && stack[at - 1]!.renderOrder > renderOrder) at--;
    if (stack.length === 0) window.addEventListener("keydown", handleKeyDown);
    stack.splice(at, 0, layer);
    queueMicrotask(() => {
      layer.opening = false;
    });
    return () => {
      stack.splice(stack.indexOf(layer), 1);
      if (stack.length === 0) window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, renderOrder]);
}
