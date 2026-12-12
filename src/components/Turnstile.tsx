"use client";

import { useEffect, useRef } from "react";

// Cloudflare Turnstile bot check for the sign-up and sign-in forms. It only appears when
// NEXT_PUBLIC_TURNSTILE_SITE_KEY is set; the matching secret key goes in Supabase (Authentication
// > Bot and Abuse Protection), which checks the token. The widget adds a hidden
// "cf-turnstile-response" field to the form it sits in.

type TurnstileApi = {
  render: (el: HTMLElement, options: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};
declare global {
  interface Window { turnstile?: TurnstileApi }
}

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";
const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let loading: Promise<void> | null = null;

function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SRC;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => { loading = null; reject(new Error("Turnstile failed to load")); };
    document.head.appendChild(s);
  });
  return loading;
}

/** Pass the form's pending flag: a token works once, so the widget renews after each attempt. */
export function Turnstile({ pending }: { pending: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const id = useRef<string | null>(null);

  useEffect(() => {
    if (!SITE_KEY) return;
    let gone = false;
    loadScript()
      .then(() => {
        if (gone || !box.current || !window.turnstile) return;
        id.current = window.turnstile.render(box.current, { sitekey: SITE_KEY, theme: "dark", size: "flexible" });
      })
      .catch(() => {});
    return () => {
      gone = true;
      if (id.current) window.turnstile?.remove(id.current);
      id.current = null;
    };
  }, []);

  useEffect(() => {
    if (!pending && id.current) window.turnstile?.reset(id.current);
  }, [pending]);

  if (!SITE_KEY) return null;
  return <div ref={box} className="min-h-[65px]" />;
}
