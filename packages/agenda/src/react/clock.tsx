"use client";

import { useEffect, useState } from "react";
import { clockAt, dayOf, floorToMinute, monthDay, weekdayName } from "../calendar";
import { useLanguage } from "./language";

/**
 * The time on this device, to the minute. Null until the page runs in a browser:
 * the server does not know the viewer's time zone.
 */
export function useNow(): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(floorToMinute(Date.now()));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** The capsule of glass above the terminal. */
export function Clock({ now }: { now: number }) {
  const day = dayOf(now);
  const language = useLanguage();
  const date = `${weekdayName(day, language)}, ${monthDay(day, language)}`;
  return (
    <div className="clock" role="img" aria-label={`${date}, ${clockAt(now)}`}>
      <span className="clock-day">{date}</span>
      <span className="clock-time">{clockAt(now)}</span>
    </div>
  );
}
