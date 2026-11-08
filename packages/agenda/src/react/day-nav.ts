"use client";

import { useEffect, useRef, useState } from "react";
import { addDays, inCalendar, type Day } from "../calendar";

/** True while the keyboard belongs to a field. An empty prompt lets shortcuts through. */
export function isTyping(event: Event): boolean {
  const field = (event.target as Element | null)?.closest?.(
    "input, select, textarea",
  ) as HTMLInputElement | null | undefined;
  return Boolean(field) && !(field?.dataset.shell !== undefined && !field.value);
}

/** The day on screen: arrow keys, swipe and a link of its own (#2026-11-23). */
export function useDayNav(
  today: Day | null,
  { keys = true, onChange }: { keys?: boolean; onChange?: (day: Day) => void } = {},
) {
  const [day, setDay] = useState<Day | null>(null);
  const latest = useRef({ day, today, onChange });
  latest.current = { day, today, onChange };

  const go = (next: Day) => {
    const current = latest.current;
    if (!current.today || !inCalendar(next, current.today) || next === current.day)
      return;
    setDay(next);
    history.replaceState(null, "", `#${next}`);
    current.onChange?.(next);
  };
  const step = (delta: number) => {
    if (latest.current.day) go(addDays(latest.current.day, delta));
  };
  const steps = useRef(step);
  steps.current = step;
  const goTo = useRef(go);
  goTo.current = go;

  useEffect(() => {
    if (!today) return;
    const fromLink = () => {
      const hash = location.hash.slice(1);
      return /^\d{4}-\d{2}-\d{2}$/.test(hash) && inCalendar(hash, today) ? hash : null;
    };
    if (!latest.current.day) setDay(fromLink() ?? today);
    const onHash = () => {
      const linked = fromLink();
      if (linked) goTo.current(linked);
    };
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, [today]);

  useEffect(() => {
    if (!keys) return;
    const onKey = (event: KeyboardEvent) => {
      if (isTyping(event)) return;
      const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (!move) return;
      event.preventDefault();
      steps.current(move);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [keys]);

  useEffect(() => {
    let start: { x: number; y: number } | null = null;
    const down = (event: TouchEvent) => {
      const touch = event.touches[0];
      start =
        touch && event.touches.length === 1
          ? { x: touch.clientX, y: touch.clientY }
          : null;
    };
    const up = (event: TouchEvent) => {
      const touch = event.changedTouches[0];
      if (!start || !touch) return;
      const x = touch.clientX - start.x;
      const y = touch.clientY - start.y;
      start = null;
      if (Math.abs(x) > 56 && Math.abs(x) > Math.abs(y) * 1.5)
        steps.current(x < 0 ? 1 : -1);
    };
    addEventListener("touchstart", down, { passive: true });
    addEventListener("touchend", up, { passive: true });
    return () => {
      removeEventListener("touchstart", down);
      removeEventListener("touchend", up);
    };
  }, []);

  return { day, go, step };
}
