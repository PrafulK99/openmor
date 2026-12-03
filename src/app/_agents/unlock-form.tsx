"use client";
// Opens a merchant's activity page. A link from `pnpm merchant:view-links` carries the token in
// the #fragment (never sent to the server); it is removed from the address bar at once and
// exchanged for an httpOnly cookie. The token can also be pasted by hand.
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import styles from "./agents.module.css";

/** POST the token; true when the server set the cookie. */
async function postToken(unlockUrl: string, token: string): Promise<boolean> {
  const res = await fetch(unlockUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token }),
    credentials: "same-origin",
  }).catch(() => null);
  return res?.status === 204;
}

export function UnlockForm({ unlockUrl }: { unlockUrl: string }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "working" | "refused">("idle");

  useEffect(() => {
    const match = /(?:^#|&)token=([^&]+)/.exec(window.location.hash);
    if (!match) return;
    // Drop the token from the address bar and history before anything else.
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    void postToken(unlockUrl, decodeURIComponent(match[1]!)).then((ok) => (ok ? router.refresh() : setState("refused")));
  }, [router, unlockUrl]);

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const token = new FormData(e.currentTarget).get("token");
    if (typeof token !== "string" || !token.trim()) return;
    setState("working");
    void postToken(unlockUrl, token.trim()).then((ok) => (ok ? router.refresh() : setState("refused")));
  }

  return (
    <main className={styles.unlock}>
      <h1>Agent activity</h1>
      <p>Open this page with your merchant link, or paste your access token.</p>
      <form onSubmit={onSubmit}>
        <input name="token" type="password" autoComplete="off" aria-label="Access token" required />
        <button type="submit" disabled={state === "working"}>
          {state === "working" ? "Opening…" : "Open"}
        </button>
      </form>
      {state === "refused" && (
        <p className={styles.error} role="alert">
          That link or token does not open this page.
        </p>
      )}
    </main>
  );
}
