"use client";

import { db } from "@/lib/firebase/client";
import { useRef } from "react";
import { LoadingState } from "@/components/shared/LoadingState";
import { SettingsAccount } from "@/v3/components/shared/SettingsAccount";
import { DraftNumberInput } from "@/v3/components/Settings/DraftNumberInput";
import { InviteCoParentSection } from "@/v3/components/Settings/InviteCoParentSection";
import { OwnersConfigEditor } from "@/v3/components/Settings/OwnersConfigEditor";
import {
  isInvertedRange,
  normalizeBottleIntervalRule,
  type BottleIntervalRulePatch,
  type OzRange,
} from "@/v3/engine/bottleIntervalRules";
import { makeDefaultSettings, POSITIVE_FIELDS } from "@/v3/firestore/settingsDefaults";
import { useLocalStorageString } from "@/v3/hooks/useLocalStorageString";
import { useV3Settings } from "@/v3/hooks/useV3Settings";
import { saveSettings } from "@/v3/repositories/settings";
import type {
  BottleIntervalRule,
  DailyRecurring,
  DaycareConfig,
  OwnerSlot,
  PumpSession,
  Settings,
  TimeMin,
  Weekday,
  WeekdayFlags,
} from "@/v3/schemas";
import { MIN_WAKE_WINDOW_MINUTES } from "@/v3/schemas";
import { newEventId } from "@/v3/lib/newEventId";
import { wholeMinutes as toWholeMinutes } from "@/v3/lib/wholeMinutes";
import { formatHM24 } from "@/v3/ui/time";
import styles from "./page.module.css";
import { useCurrentChild } from "@/v3/context/ChildProvider";

const ACCORDION_STORAGE_KEY = "bdp.settings.accordion.openSlug";
const DEFAULT_OPEN_SLUG = "wake-bedtime";

function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function parseTime(s: string): TimeMin {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (!m) return 0;
  return Number(m[1]) * 60 + Number(m[2]);
}

export default function SettingsPage() {
  const CHILD_ID = useCurrentChild().id;
  const { settings, loading } = useV3Settings(CHILD_ID);
  const [openSlug, setOpenSlug] = useLocalStorageString(ACCORDION_STORAGE_KEY, DEFAULT_OPEN_SLUG);

  function handleToggle(slug: string): void {
    setOpenSlug(openSlug === slug ? "" : slug);
  }

  if (loading) {
    return (
      <main className={styles.page}>
        <LoadingState label="Loading settings" />
      </main>
    );
  }

  // Fall back to defaults before the first save creates the Firestore doc.
  const value: Settings = settings ?? makeDefaultSettings(CHILD_ID);
  const persist = (next: Settings) => {
    void saveSettings(db, CHILD_ID, next);
  };
  const set = <K extends keyof Settings>(key: K, v: Settings[K]) => persist({ ...value, [key]: v });

  return (
    <main className={styles.page}>
      <h1 className={styles.heading}>Settings</h1>

      <Section title="Owners" isOpen={openSlug === "owners"} onToggle={handleToggle}>
        <OwnersConfigEditor value={value.owners} onChange={(owners) => set("owners", owners)} />
      </Section>

      <Section
        title="Invite a co-parent"
        isOpen={openSlug === "invite-a-co-parent"}
        onToggle={handleToggle}
      >
        <InviteCoParentSection />
      </Section>

      <Section title="Wake & bedtime" isOpen={openSlug === "wake-bedtime"} onToggle={handleToggle}>
        <TimeRow
          id="defaultWakeTime"
          label="Default wake time"
          value={value.defaultWakeTime}
          onChange={(v) => set("defaultWakeTime", v)}
        />
        <TimeRow
          id="bedtimeThreshold"
          label="Latest nap end (bedtime threshold)"
          value={value.bedtimeThreshold}
          onChange={(v) => set("bedtimeThreshold", v)}
          help="If a projected nap would end past this, drop it — bedtime takes over at earliest bedtime."
        />
        <TimeRow
          id="earliestBedtime"
          label="Earliest bedtime"
          value={value.earliestBedtime}
          onChange={(v) => set("earliestBedtime", v)}
          help="Floor for projected bedtime — engine never projects bedtime before this."
        />
      </Section>

      <Section title="Naps" isOpen={openSlug === "naps"} onToggle={handleToggle}>
        <NumberRow
          id="defaultNapLengthMinutes"
          wholeMinutes
          label="Default nap length (min)"
          value={value.defaultNapLengthMinutes}
          onChange={(v) => set("defaultNapLengthMinutes", v)}
        />
        <NumberRow
          id="shortNapThresholdMinutes"
          wholeMinutes
          label="Short nap threshold (min)"
          value={value.shortNapThresholdMinutes}
          onChange={(v) => set("shortNapThresholdMinutes", v)}
          help="A recorded nap shorter than this counts as 'short' and triggers the adjustment below for the next wake window."
        />
        <NumberRow
          id="shortNapAdjustmentMinutes"
          wholeMinutes
          label="Short nap adjustment (min)"
          value={value.shortNapAdjustmentMinutes}
          onChange={(v) => set("shortNapAdjustmentMinutes", v)}
          help="How many minutes to shrink the next wake window when the previous nap was short."
        />
        <NumberRow
          id="putdownLeadMinutes"
          wholeMinutes
          label="Putdown lead (min)"
          value={value.putdownLeadMinutes}
          onChange={(v) => set("putdownLeadMinutes", v)}
          help="Wind-down before naps; renders as a virtual block on the timeline."
        />
        <NumberRow
          id="napDurationMin"
          wholeMinutes
          label="Min nap duration (min)"
          value={value.napDurationMin}
          onChange={(v) => set("napDurationMin", v)}
          help="Soft lower bound for nap duration inputs (e.g. the edit drawer)."
        />
        <NumberRow
          id="napDurationMax"
          wholeMinutes
          label="Max nap duration (min)"
          value={value.napDurationMax}
          onChange={(v) => set("napDurationMax", v)}
          help="Soft upper bound for nap duration inputs (e.g. the edit drawer)."
        />
      </Section>

      <Section
        title="Wake windows by nap"
        isOpen={openSlug === "wake-windows-by-nap"}
        onToggle={handleToggle}
      >
        <WakeWindowsRow
          value={value.wakeWindowsMinutes}
          onChange={(v) => set("wakeWindowsMinutes", v)}
        />
      </Section>

      <Section title="Bottles" isOpen={openSlug === "bottles"} onToggle={handleToggle}>
        <NumberRow
          id="defaultBottleAmountOz"
          label="Default amount (oz)"
          step={0.5}
          value={value.defaultBottleAmountOz}
          onChange={(v) => set("defaultBottleAmountOz", v)}
        />
        <NumberRow
          id="defaultBottleIntervalMinutes"
          wholeMinutes
          label="Default interval (min)"
          value={value.defaultBottleIntervalMinutes}
          onChange={(v) => set("defaultBottleIntervalMinutes", v)}
        />
        <NumberRow
          id="minBottleIntervalMinutes"
          wholeMinutes
          label="Min interval (min)"
          value={value.minBottleIntervalMinutes}
          onChange={(v) => set("minBottleIntervalMinutes", v)}
        />
        <NumberRow
          id="bufferAfterWakeMinutes"
          wholeMinutes
          label="Buffer after wake (min)"
          value={value.bottleChain.bufferAfterWakeMinutes}
          onChange={(v) => set("bottleChain", { ...value.bottleChain, bufferAfterWakeMinutes: v })}
          help="Delay before the first projected bottle when none has been recorded yet."
        />
        <BottleIntervalRulesRow
          value={value.bottleIntervalRules}
          onChange={(v) => set("bottleIntervalRules", v)}
        />
      </Section>

      <Section title="Pumps" isOpen={openSlug === "pumps"} onToggle={handleToggle}>
        <OwnerSlotRow
          id="pumpOwnerSlot"
          label="Pump owner"
          value={value.pumpOwnerSlot}
          owners={value.owners}
          onChange={(v) => set("pumpOwnerSlot", v)}
        />
        <NumberRow
          id="defaultPumpDurationMinutes"
          wholeMinutes
          label="Default pump duration (min)"
          value={value.defaultPumpDurationMinutes}
          onChange={(v) => set("defaultPumpDurationMinutes", v)}
          help="How long a pump session typically takes; pumps render as duration blocks of this length."
        />
        <div className={styles.subSectionHeading}>Pump times</div>
        <PumpTimesRow
          value={value.pumpTimes}
          defaultDuration={value.defaultPumpDurationMinutes}
          onChange={(v) => set("pumpTimes", v)}
        />
      </Section>

      <Section title="Dream feed" isOpen={openSlug === "dream-feed"} onToggle={handleToggle}>
        <CheckboxRow
          id="dreamFeedEnabled"
          label="Project a dream-feed bottle"
          value={value.dreamFeedEnabled}
          onChange={(v) => set("dreamFeedEnabled", v)}
          help="When enabled, the engine emits a projected bottle at the dream-feed time below. It counts toward bottles per day and auto-records when the time arrives."
        />
        <TimeRow
          id="dreamFeedTime"
          label="Dream feed time"
          value={value.dreamFeedTime}
          onChange={(v) => set("dreamFeedTime", v)}
          disabled={!value.dreamFeedEnabled}
          help="When the projected dream-feed bottle is anchored (e.g. 11:00pm)."
        />
      </Section>

      <Section title="Daycare" isOpen={openSlug === "daycare"} onToggle={handleToggle}>
        <DaycareEditor value={value.daycare} onChange={(v) => set("daycare", v)} />
      </Section>

      <Section
        title="Daily recurring"
        isOpen={openSlug === "daily-recurring"}
        onToggle={handleToggle}
      >
        <DailyRecurringEditor
          value={value.dailyRecurring}
          owners={value.owners}
          onChange={(v) => set("dailyRecurring", v)}
        />
      </Section>

      <Section
        title="Timeline display"
        isOpen={openSlug === "timeline-display"}
        onToggle={handleToggle}
      >
        <ColorModeRow
          id="timelineColorMode"
          label="Block color mode"
          value={value.timelineColorMode}
          onChange={(v) => set("timelineColorMode", v)}
          help="Blocks can color-code by event type or by who owns the slot."
        />
        <NumberRow
          id="timelinePxPerHour"
          label="Timeline space — px per hour"
          value={value.timelinePxPerHour}
          onChange={(v) => set("timelinePxPerHour", v)}
          help="Vertical scale of the daily timeline. Higher = larger blocks. 70–220 recommended."
        />
      </Section>

      <SettingsAccount />
    </main>
  );
}

function Section({
  title,
  isOpen,
  onToggle,
  children,
}: {
  title: string;
  isOpen: boolean;
  onToggle: (slug: string) => void;
  children: React.ReactNode;
}) {
  const slug = slugify(title);
  return (
    <details className={styles.section} open={isOpen}>
      <summary
        className={styles.sectionSummary}
        onClick={(e) => {
          e.preventDefault();
          onToggle(slug);
        }}
      >
        <span className={styles.sectionChevron} aria-hidden="true">
          ▶
        </span>
        <h2 className={styles.sectionTitle}>{title}</h2>
      </summary>
      <div className={styles.sectionBody}>{children}</div>
    </details>
  );
}

function TimeRow({
  id,
  label,
  value,
  onChange,
  help,
  disabled,
}: {
  id: string;
  label: string;
  value: TimeMin;
  onChange: (next: TimeMin) => void;
  help?: string;
  disabled?: boolean;
}) {
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.fieldLabel}>
        {label}
      </label>
      <input
        id={id}
        type="time"
        value={formatHM24(value)}
        onChange={(e) => onChange(parseTime(e.target.value))}
        disabled={disabled === true}
        className={styles.input}
      />
      {help && <span className={styles.fieldHelp}>{help}</span>}
    </div>
  );
}

function NumberRow({
  id,
  label,
  value,
  onChange,
  step,
  help,
  wholeMinutes,
}: {
  id: string;
  label: string;
  value: number;
  onChange: (next: number) => void;
  step?: number;
  wholeMinutes?: boolean;
  help?: string;
}) {
  const beforeEdit = useRef(value);
  // What this edit has saved. `value` is no guide: it lags the save and moves for a co-parent too.
  const sent = useRef<number>(undefined);
  const refusesZero = (POSITIVE_FIELDS as readonly string[]).includes(id);
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.fieldLabel}>
        {label}
      </label>
      <DraftNumberInput
        id={id}
        value={value}
        step={step ?? 1}
        min={0}
        onFocus={() => {
          beforeEdit.current = value;
          sent.current = undefined;
        }}
        onText={(text) => {
          // Backspacing "180" saves 18 then 1 on the way, so empty puts back the earlier value.
          if (text === "") {
            if (sent.current !== undefined) onChange(beforeEdit.current);
            sent.current = undefined;
            return;
          }
          const n = Number(text);
          if (!Number.isFinite(n) || (refusesZero && n <= 0)) return;
          sent.current = wholeMinutes === true ? toWholeMinutes(n) : n;
          onChange(sent.current);
        }}
        className={styles.input}
      />
      {help && <span className={styles.fieldHelp}>{help}</span>}
    </div>
  );
}

/** "85" passes through "8", which is never saved. */
function WakeWindowInput({
  id,
  minutes,
  onChange,
}: {
  id: string;
  minutes: number;
  onChange: (next: number) => void;
}) {
  return (
    <DraftNumberInput
      id={id}
      value={minutes}
      min={MIN_WAKE_WINDOW_MINUTES}
      aria-describedby="ww-help"
      onText={(text) => {
        if (Number(text) >= MIN_WAKE_WINDOW_MINUTES) onChange(toWholeMinutes(Number(text)));
      }}
      className={styles.repeaterInputFlex}
    />
  );
}

function WakeWindowsRow({
  value,
  onChange,
}: {
  value: number[];
  onChange: (next: number[]) => void;
}) {
  return (
    <div className={styles.repeater}>
      <small id="ww-help" className={styles.fieldHelp}>
        Minutes awake before each nap. Anything under {MIN_WAKE_WINDOW_MINUTES} is not saved.
      </small>
      {value.map((mins, i) => (
        <div key={i} className={styles.repeaterRow}>
          <label htmlFor={`ww-${i}`} className={styles.repeaterLabelWide}>
            {i === 0 ? "After wake-up" : `After nap ${i}`}
          </label>
          <WakeWindowInput
            key={value.length} // Rows have no id, so a changed count drops any open edit.
            id={`ww-${i}`}
            minutes={mins}
            onChange={(minutes) => onChange(value.map((m, j) => (j === i ? minutes : m)))}
          />
          <button
            type="button"
            onClick={() => onChange(value.filter((_, j) => j !== i))}
            aria-label={`Remove wake window ${i + 1}`}
            className={styles.iconButton}
          >
            ×
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange([...value, value[value.length - 1] ?? 180])}
        className={styles.addButton}
      >
        + Add wake window
      </button>
    </div>
  );
}

function PumpTimesRow({
  value,
  defaultDuration,
  onChange,
}: {
  value: PumpSession[];
  defaultDuration: number;
  onChange: (next: PumpSession[]) => void;
}) {
  const setTime = (i: number, t: TimeMin) => {
    const next = value.map((s, j) => (j === i ? { ...s, time: t } : s));
    onChange(next);
  };
  const setDuration = (i: number, raw: string) => {
    const next = value.map((s, j) => {
      if (j !== i) return s;
      if (raw === "") {
        // Omit the key so the engine falls back to default duration.
        const { durationMinutes: _omit, ...rest } = s;
        return rest;
      }
      const n = Number(raw);
      if (!Number.isFinite(n) || n <= 0) return s;
      return { ...s, durationMinutes: toWholeMinutes(n) };
    });
    onChange(next);
  };
  return (
    <div className={styles.repeater}>
      {value.map((s, i) => (
        <div key={i} className={styles.repeaterRow}>
          <label htmlFor={`pump-${i}`} className={styles.repeaterLabelNarrow}>
            Pump {i + 1}
          </label>
          <input
            id={`pump-${i}`}
            type="time"
            value={formatHM24(s.time)}
            onChange={(e) => setTime(i, parseTime(e.target.value))}
            className={styles.repeaterInputFlex}
          />
          <DraftNumberInput
            key={value.length} // Rows have no id, so a changed count drops any open edit.
            min={1}
            placeholder={String(defaultDuration)}
            value={s.durationMinutes ?? ""}
            onText={(text) => setDuration(i, text)}
            aria-label={`Pump ${i + 1} duration (min) — leave blank for default`}
            className={styles.repeaterInputSm}
          />
          <span className={styles.repeaterText}>min</span>
          <button
            type="button"
            onClick={() => onChange(value.filter((_, j) => j !== i))}
            aria-label={`Remove pump ${i + 1}`}
            className={styles.iconButton}
          >
            ×
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange([...value, { time: 12 * 60 }])}
        className={styles.addButton}
      >
        + Add pump time
      </button>
    </div>
  );
}

function OzInput({
  label,
  className,
  placeholder,
  value,
  onChange,
}: {
  label: string;
  className: string | undefined;
  placeholder?: string;
  value: number | undefined;
  onChange: (next: number | undefined) => void;
}) {
  return (
    <DraftNumberInput
      step={0.5}
      min={0}
      placeholder={placeholder}
      value={value ?? ""}
      onText={(text) => onChange(text === "" ? undefined : Number(text))}
      aria-label={label}
      className={className}
    />
  );
}

function BottleIntervalRulesRow({
  value,
  onChange,
}: {
  value: BottleIntervalRule[];
  onChange: (next: BottleIntervalRule[]) => void;
}) {
  const update = (i: number, patch: BottleIntervalRulePatch) => {
    onChange(value.map((r, j) => (j === i ? normalizeBottleIntervalRule(r, patch) : r)));
  };
  const updateRange = (i: number, range: OzRange) => {
    if (!isInvertedRange(range)) update(i, range);
  };
  return (
    <div className={styles.repeater}>
      <label className={styles.subSectionHeading}>Amount → interval rules</label>
      <small className={styles.fieldHelp}>
        After a bottle of N oz, expect the next bottle in M minutes. Most-specific (narrowest) range
        wins on overlap. Falls back to default interval when no rule matches. A min above the max is
        not saved: raise the max first.
      </small>
      {value.map((rule, i) => (
        <div key={i} className={styles.repeaterRowWrap}>
          <OzInput
            key={`min-${value.length}`} // Rules have no id, so a changed count drops any open edit.
            label={`Rule ${i + 1} min oz`}
            className={styles.repeaterInputSm}
            value={rule.minOz}
            onChange={(oz) => oz !== undefined && updateRange(i, { ...rule, minOz: oz })}
          />
          <span className={styles.repeaterText}>–</span>
          <OzInput
            key={`max-${value.length}`}
            label={`Rule ${i + 1} max oz`}
            className={styles.repeaterInputMd}
            placeholder="∞"
            value={rule.maxOz}
            onChange={(oz) => updateRange(i, { ...rule, maxOz: oz })}
          />
          <span className={styles.repeaterText}>oz →</span>
          <DraftNumberInput
            key={`interval-${value.length}`}
            step={5}
            min={1}
            value={rule.intervalMinutes}
            // ≤0 would cause engine cascade loops
            onText={(text) =>
              update(i, { intervalMinutes: Math.max(1, toWholeMinutes(Number(text))) })
            }
            aria-label={`Rule ${i + 1} interval minutes`}
            className={styles.repeaterInputMd}
          />
          <span className={styles.repeaterText}>min</span>
          <button
            type="button"
            onClick={() => onChange(value.filter((_, j) => j !== i))}
            aria-label={`Remove rule ${i + 1}`}
            className={styles.iconButton}
          >
            ×
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange([...value, { minOz: 0, intervalMinutes: 180 }])}
        className={styles.addButton}
      >
        + Add rule
      </button>
    </div>
  );
}

function ColorModeRow({
  id,
  label,
  value,
  onChange,
  help,
}: {
  id: string;
  label: string;
  value: "type" | "owner";
  onChange: (next: "type" | "owner") => void;
  help?: string;
}) {
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.fieldLabel}>
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value as "type" | "owner")}
        className={styles.input}
      >
        <option value="type">Event type (recommended)</option>
        <option value="owner">Owner</option>
      </select>
      {help && <small className={styles.fieldHelp}>{help}</small>}
    </div>
  );
}

function CheckboxRow({
  id,
  label,
  value,
  onChange,
  help,
  disabled,
}: {
  id: string;
  label: string;
  value: boolean;
  onChange: (next: boolean) => void;
  help?: string;
  disabled?: boolean;
}) {
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.checkboxLabel}>
        <input
          id={id}
          type="checkbox"
          checked={value}
          disabled={disabled === true}
          onChange={(e) => onChange(e.target.checked)}
          className={styles.checkboxInput}
        />
        {label}
      </label>
      {help && <small className={styles.fieldHelp}>{help}</small>}
    </div>
  );
}

function OwnerSlotRow({
  id,
  label,
  value,
  owners,
  onChange,
}: {
  id: string;
  label: string;
  value: OwnerSlot;
  owners: Settings["owners"];
  onChange: (next: OwnerSlot) => void;
}) {
  const labelFor = (slot: "parent1" | "parent2", fallback: string): string => {
    const name = owners[slot].displayName.trim();
    return name.length > 0 ? name : fallback;
  };
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.fieldLabel}>
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value as OwnerSlot)}
        className={styles.input}
      >
        <option value="parent1">{labelFor("parent1", "Parent 1")}</option>
        <option value="parent2">{labelFor("parent2", "Parent 2")}</option>
      </select>
    </div>
  );
}

function DaycareEditor({
  value,
  onChange,
}: {
  value: DaycareConfig;
  onChange: (next: DaycareConfig) => void;
}) {
  const timesOK = value.dropoffTime < value.pickupTime;
  return (
    <>
      <CheckboxRow
        id="daycare-enabled"
        label="Enable daycare"
        value={value.enabled}
        onChange={(enabled) => onChange({ ...value, enabled })}
        help="On enabled days, daycare dropoff and pickup times will automatically be displayed."
      />
      <TimeRow
        id="daycare-dropoff"
        label="Dropoff time"
        value={value.dropoffTime}
        onChange={(dropoffTime) => onChange({ ...value, dropoffTime })}
      />
      <TimeRow
        id="daycare-pickup"
        label="Pickup time"
        value={value.pickupTime}
        onChange={(pickupTime) => onChange({ ...value, pickupTime })}
      />
      {!timesOK && (
        <small className={styles.fieldHelp} role="alert">
          Dropoff must be before pickup.
        </small>
      )}
      <WeekdaysRow
        value={value.weekdays}
        onChange={(weekdays) => onChange({ ...value, weekdays })}
      />
    </>
  );
}

const WEEKDAY_LABELS: ReadonlyArray<{ key: Weekday; label: string }> = [
  { key: "mon", label: "Mon" },
  { key: "tue", label: "Tue" },
  { key: "wed", label: "Wed" },
  { key: "thu", label: "Thu" },
  { key: "fri", label: "Fri" },
  { key: "sat", label: "Sat" },
  { key: "sun", label: "Sun" },
];

function WeekdaysRow({
  value,
  onChange,
}: {
  value: WeekdayFlags;
  onChange: (next: WeekdayFlags) => void;
}) {
  return (
    <div className={styles.field}>
      <label className={styles.fieldLabel}>Active weekdays</label>
      <div className={styles.weekdays}>
        {WEEKDAY_LABELS.map(({ key, label }) => (
          <label key={key} className={styles.weekdayPill}>
            <input
              type="checkbox"
              checked={value[key]}
              onChange={(e) => onChange({ ...value, [key]: e.target.checked })}
            />
            {label}
          </label>
        ))}
      </div>
    </div>
  );
}

function DailyRecurringEditor({
  value,
  owners,
  onChange,
}: {
  value: DailyRecurring[];
  owners: Settings["owners"];
  onChange: (next: DailyRecurring[]) => void;
}) {
  const update = (i: number, patch: Partial<DailyRecurring>) => {
    onChange(value.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  };
  const removeField = <K extends keyof DailyRecurring>(i: number, key: K) => {
    const { [key]: _omit, ...rest } = value[i];
    onChange(value.map((r, j) => (j === i ? (rest as DailyRecurring) : r)));
  };
  const remove = (i: number) => onChange(value.filter((_, j) => j !== i));
  const add = () =>
    onChange([
      ...value,
      {
        id: newEventId("daily-recurring"),
        label: "",
        time: 12 * 60,
        enabled: true,
      },
    ]);

  return (
    <div className={styles.repeater}>
      {value.length === 0 && (
        <small className={styles.fieldHelp}>
          No recurring events yet. Add things like &quot;Walk&quot;, &quot;Cook dinner&quot;, or any
          fixed-time event that happens every day.
        </small>
      )}
      {value.map((item, i) => (
        <div key={item.id} className={styles.recurringCard}>
          <div className={styles.recurringRow}>
            <CheckboxRow
              id={`recur-${item.id}-enabled`}
              label="Enabled"
              value={item.enabled}
              onChange={(enabled) => update(i, { enabled })}
            />
          </div>
          <div className={styles.recurringRow}>
            <div className={styles.field}>
              <label htmlFor={`recur-${item.id}-label`} className={styles.fieldLabel}>
                Label
              </label>
              <input
                id={`recur-${item.id}-label`}
                type="text"
                value={item.label}
                onChange={(e) => update(i, { label: e.target.value })}
                className={styles.input}
                placeholder="e.g. Walk"
              />
            </div>
            <div className={styles.field}>
              <label htmlFor={`recur-${item.id}-time`} className={styles.fieldLabel}>
                Time
              </label>
              <input
                id={`recur-${item.id}-time`}
                type="time"
                value={formatHM24(item.time)}
                onChange={(e) => update(i, { time: parseTime(e.target.value) })}
                className={styles.input}
              />
            </div>
          </div>
          <div className={styles.recurringRow}>
            <div className={styles.field}>
              <label htmlFor={`recur-${item.id}-duration`} className={styles.fieldLabel}>
                Duration (min)
              </label>
              <DraftNumberInput
                id={`recur-${item.id}-duration`}
                min={1}
                placeholder="instant"
                value={item.durationMinutes ?? ""}
                onText={(raw) => {
                  if (raw === "") {
                    removeField(i, "durationMinutes");
                    return;
                  }
                  const n = Number(raw);
                  if (Number.isFinite(n) && n > 0)
                    update(i, { durationMinutes: toWholeMinutes(n) });
                }}
                className={styles.input}
              />
            </div>
            <div className={styles.field}>
              <label htmlFor={`recur-${item.id}-owner`} className={styles.fieldLabel}>
                Default owner
              </label>
              <select
                id={`recur-${item.id}-owner`}
                value={item.defaultOwnerSlot ?? ""}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === "") {
                    removeField(i, "defaultOwnerSlot");
                    return;
                  }
                  update(i, { defaultOwnerSlot: v as OwnerSlot });
                }}
                className={styles.input}
              >
                <option value="">— none —</option>
                <option value="parent1">{owners.parent1.displayName.trim() || "Parent 1"}</option>
                <option value="parent2">{owners.parent2.displayName.trim() || "Parent 2"}</option>
              </select>
            </div>
          </div>
          <button
            type="button"
            onClick={() => remove(i)}
            aria-label={`Remove ${item.label || `recurring item ${i + 1}`}`}
            className={styles.iconButton}
          >
            Remove
          </button>
        </div>
      ))}
      <button type="button" onClick={add} className={styles.addButton}>
        + Add recurring event
      </button>
    </div>
  );
}
