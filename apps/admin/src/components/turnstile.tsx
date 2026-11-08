"use client";

import * as React from "react";

type TurnstileApi = {
  render: (
    element: HTMLElement,
    options: {
      sitekey: string;
      callback: (token: string) => void;
      "expired-callback"?: () => void;
      "error-callback"?: () => void;
      theme?: "auto" | "light" | "dark";
      language?: string;
      appearance?: "always" | "execute" | "interaction-only";
    },
  ) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_SRC =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let loading: Promise<void> | null = null;

function loadScript() {
  if (window.turnstile) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      loading = null;
      reject(new Error("Turnstile unavailable"));
    };
    document.head.appendChild(script);
  });
  return loading;
}

export type TurnstileHandle = { reset: () => void };

/**
 * Cloudflare Turnstile (anti-bot). Renders nothing without a site key, so local
 * development works without it. Usually invisible: it only shows a checkbox
 * when Cloudflare wants an interaction.
 */
export const Turnstile = React.forwardRef<
  TurnstileHandle,
  { onToken: (token: string | null) => void }
>(function Turnstile({ onToken }, ref) {
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const box = React.useRef<HTMLDivElement>(null);
  const widget = React.useRef<string | null>(null);
  const [failed, setFailed] = React.useState(false);
  const tokenRef = React.useRef(onToken);
  React.useEffect(() => {
    tokenRef.current = onToken;
  }, [onToken]);

  React.useImperativeHandle(ref, () => ({
    reset: () => {
      tokenRef.current(null);
      if (widget.current && window.turnstile) window.turnstile.reset(widget.current);
    },
  }));

  React.useEffect(() => {
    if (!siteKey || !box.current) return;
    let cancelled = false;
    loadScript()
      .then(() => {
        if (cancelled || !box.current || !window.turnstile) return;
        widget.current = window.turnstile.render(box.current, {
          sitekey: siteKey,
          theme: "auto",
          language: "en",
          appearance: "interaction-only",
          callback: (token) => tokenRef.current(token),
          "expired-callback": () => tokenRef.current(null),
          "error-callback": () => tokenRef.current(null),
        });
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      if (widget.current && window.turnstile) window.turnstile.remove(widget.current);
      widget.current = null;
    };
  }, [siteKey]);

  if (!siteKey) return null;
  return (
    <div className="grid justify-items-center">
      <div ref={box} />
      {failed ? (
        <p role="alert" className="text-xs text-negative">
          Could not load the anti-bot check. Reload the page.
        </p>
      ) : null}
    </div>
  );
});

/** Token state for a form; `waiting` holds the submit button until there is one. */
export function useTurnstile() {
  const [token, setToken] = React.useState<string | null>(null);
  const ref = React.useRef<TurnstileHandle>(null);
  return {
    ref,
    setToken,
    token: token ?? undefined,
    waiting: Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY) && !token,
    reset: () => ref.current?.reset(),
  };
}
