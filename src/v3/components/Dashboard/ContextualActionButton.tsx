"use client";

import { type Event, type TimeMin } from "@/v3/schemas";
import { currentLocalMinutes } from "@/v3/ui/time";
import { ActionButton } from "./ActionButton";

export type ContextualActionButtonProps = {
  inProgressNap: Event | undefined;
  onEndNap: (nap: Event, endTime: TimeMin) => Promise<void> | void;
};

export function ContextualActionButton({ inProgressNap, onEndNap }: ContextualActionButtonProps) {
  if (!inProgressNap) return null;
  return (
    <ActionButton
      variant="primary"
      onClick={() => void onEndNap(inProgressNap, currentLocalMinutes())}
      aria-live="polite"
    >
      End nap
    </ActionButton>
  );
}
