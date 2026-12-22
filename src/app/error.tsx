"use client";

import { useEffect } from "react";
import Link from "next/link";
import styles from "./error.module.css";

export type ErrorPageProps = {
  error: Error & { digest?: string };
  unstable_retry: () => void;
};

export default function ErrorPage({ error, unstable_retry }: ErrorPageProps) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className={styles.root}>
      <div role="alert">
        <h1 className={styles.title}>This page could not load</h1>
        <p className={styles.body}>
          Your logged events are safe. If you just changed a setting, open Settings and change it
          back.
        </p>
      </div>
      <Link href="/settings" className={styles.primary}>
        Open Settings
      </Link>
      <button type="button" onClick={() => unstable_retry()} className={styles.secondary}>
        Try again
      </button>
    </main>
  );
}
