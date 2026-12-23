/** Stays at the top of /tomorrow while scrolling, because most edits are made far down the preview. */

"use client";

import { ActionButton } from "../Dashboard/ActionButton";
import styles from "./UnconfirmedChangesNotice.module.css";

export type UnconfirmedChangesNoticeProps = {
  /** A confirmed plan has edits that are not part of it yet. */
  changed: boolean;
  /** Why the last write failed. Shown with or without unconfirmed changes. */
  error: string | null;
  onConfirm: () => void;
  onDiscard: () => void;
};

export function UnconfirmedChangesNotice({
  changed,
  error,
  onConfirm,
  onDiscard,
}: UnconfirmedChangesNoticeProps) {
  if (!changed && !error) return null;
  return (
    <section className={styles.notice} aria-label="Plan status">
      {changed && (
        <>
          <p className={styles.message} role="status">
            <strong>Your changes are not confirmed.</strong> Tomorrow will use the plan you
            confirmed, without them.
          </p>
          <div className={styles.actions}>
            <ActionButton variant="primary" onClick={onConfirm}>
              Confirm changes
            </ActionButton>
            <ActionButton variant="secondary" onClick={onDiscard}>
              Discard changes
            </ActionButton>
          </div>
        </>
      )}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
