import { RANGE_PRESETS, type RangePreset } from "@/v3/lib/history/series";
import styles from "./PeriodPicker.module.css";

export type PeriodPickerProps = {
  value: RangePreset;
  onChange: (preset: RangePreset) => void;
};

/** How far back a trend looks, from a week to the child's whole history. */
export function PeriodPicker({ value, onChange }: PeriodPickerProps) {
  return (
    <fieldset className={styles.group}>
      <legend className={styles.legend}>Period</legend>
      {RANGE_PRESETS.map((preset) => (
        <label key={preset.id} className={styles.option}>
          <input
            className={styles.input}
            type="radio"
            name="history-period"
            aria-label={preset.name}
            checked={preset.id === value}
            onChange={() => onChange(preset.id)}
          />
          <span className={styles.face}>{preset.label}</span>
        </label>
      ))}
    </fieldset>
  );
}
