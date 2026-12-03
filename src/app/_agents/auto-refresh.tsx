"use client";
// Re-renders the activity page from the server every few seconds while the tab is visible.
// Polling, not a held-open stream: serverless functions must not hang on a connection.
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import styles from "./agents.module.css";

export const REFRESH_MS = 5000;

export function AutoRefresh() {
  const router = useRouter();
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const onVisibility = () => {
      const now = document.visibilityState === "visible";
      setVisible(now);
      if (now) router.refresh();
    };
    document.addEventListener("visibilitychange", onVisibility);
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, REFRESH_MS);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [router]);

  return (
    <span className={`${styles.live} ${visible ? "" : styles.paused}`} role="status">
      <span className={styles.dot} aria-hidden="true" />
      {visible ? `Live · updates every ${REFRESH_MS / 1000} s` : "Paused while hidden"}
    </span>
  );
}
