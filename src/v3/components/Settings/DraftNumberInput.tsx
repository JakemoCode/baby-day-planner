"use client";

import { useState, type InputHTMLAttributes } from "react";

type Props = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "type" | "value" | "onChange" | "onBlur"
> & {
  value: number | string;
  onText: (text: string) => void;
};

/**
 * Shows the typed text until blur. A saved value comes back repaired (rounded, say),
 * and writing it into the box mid-typing would make the next digit append to it.
 */
export function DraftNumberInput({ value, onText, ...rest }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      {...rest}
      type="number"
      value={draft ?? value}
      onChange={(e) => {
        setDraft(e.target.value);
        onText(e.target.value);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}
