"use client";

import type { CSSProperties, ReactNode } from "react";
import {
  DAY_END,
  clockAt,
  dayNumber,
  dayOf,
  inCalendar,
  minuteOf,
  monthCells,
  monthTitle,
  type Day,
} from "../calendar";
import {
  blockName,
  isPast,
  laneOf,
  rangeText,
  segmentsOn,
  timelineOn,
  type Block,
  type Slot,
  type Status,
} from "../rules";

export const PROMPT = "salles@macbook ~ %";

const percent = (minute: number) => `${(minute / DAY_END) * 100}%`;

/** Where a slot sits on the day. */
export const slotStyle = (slot: Slot) =>
  ({ "--s": percent(slot.from), "--w": percent(slot.to - slot.from) }) as CSSProperties;

export function TitleBar({ children }: { children: ReactNode }) {
  return (
    <header className="bar-title">
      <span className="lights" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <span>{children}</span>
    </header>
  );
}

export function Command({ children }: { children: ReactNode }) {
  return (
    <p>
      <span className="prompt">{PROMPT}</span> {children}
    </p>
  );
}

export function StatusLine({ status }: { status: Status }) {
  return (
    <>
      <span className={`tag ${status.free ? "free" : ""}`}>{status.tag}</span>{" "}
      {status.until}
      {status.note ? <span className="dim"> · {status.note}</span> : null}
    </>
  );
}

/** The 24 hours beside the day. */
export function Hours() {
  return Array.from({ length: 24 }, (_, hour) => (
    <span key={hour} className="vhour" style={{ top: `${(hour / 24) * 100}%` }}>
      {String(hour).padStart(2, "0")}:00
    </span>
  ));
}

export function NowLine({ day, now }: { day: Day; now: number }) {
  if (dayOf(now) !== day) return null;
  return (
    <div className="vnow" style={{ top: percent(minuteOf(now)) }}>
      <span>{clockAt(now)}</span>
    </div>
  );
}

/** A free slot, on the site and in the admin. */
export function FreeBar({ slot, day, now }: { slot: Slot; day: Day; now: number }) {
  return (
    <div
      className={`vbar free ${isPast(slot, day, now) ? "past" : ""}`}
      style={slotStyle(slot)}
    >
      <span>{rangeText(slot)} free</span>
    </div>
  );
}

/** The day as everyone sees it. */
export function DayBoard({
  blocks,
  day,
  now,
}: {
  blocks: Block[];
  day: Day;
  now: number;
}) {
  return (
    <div className="vboard">
      <Hours />
      <div className="lane">
        {timelineOn(blocks, day).map((item) =>
          item.free ? (
            <FreeBar key={item.from} slot={item} day={day} now={now} />
          ) : (
            <div
              key={item.block.id}
              className={`vbar ${laneOf(item.block)} ${isPast(item, day, now) ? "past" : ""}`}
              style={slotStyle(item)}
            >
              <span>
                {rangeText(item)} {blockName(item.block)}
              </span>
            </div>
          ),
        )}
      </div>
      <NowLine day={day} now={now} />
    </div>
  );
}

/** The month, like the output of cal. */
export function MonthGrid({
  month,
  selected,
  today,
  blocks,
  onPick,
  onMonth,
}: {
  month: string;
  selected: Day;
  today: Day;
  blocks: Block[];
  onPick: (day: Day) => void;
  onMonth: (delta: number) => void;
}) {
  return (
    <div className="cal">
      <p className="cal-title">
        <button type="button" aria-label="Previous month" onClick={() => onMonth(-1)}>
          &lt;
        </button>
        <span>{monthTitle(`${month}-01`)}</span>
        <button type="button" aria-label="Next month" onClick={() => onMonth(1)}>
          &gt;
        </button>
      </p>
      <div className="cal-grid">
        {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((name) => (
          <i key={name}>{name}</i>
        ))}
        {monthCells(month).map((day, index) =>
          day ? (
            <button
              key={day}
              type="button"
              disabled={!inCalendar(day, today)}
              aria-current={day === selected ? "date" : undefined}
              className={`${day === today ? "today" : ""} ${
                segmentsOn(blocks, day).length ? "has" : ""
              }`}
              onClick={() => onPick(day)}
            >
              {String(dayNumber(day)).padStart(2, " ")}
            </button>
          ) : (
            <span key={`blank-${index}`} />
          ),
        )}
      </div>
    </div>
  );
}
