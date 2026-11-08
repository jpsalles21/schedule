"use client";

import { useEffect } from "react";

/**
 * Registers the app's service worker, which makes it installable and lets it open
 * without a connection. Only in production: in development it would keep stale
 * copies of the dev server's files.
 */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator))
      return;
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  return null;
}
