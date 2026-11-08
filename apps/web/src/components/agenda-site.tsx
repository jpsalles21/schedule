"use client";

import * as React from "react";
import {
  clockAt,
  dayOf,
  dayTitle,
  monthOf,
  shiftMonth,
  statusAt,
  type Block,
} from "@schedule/agenda";
import {
  Clock,
  Command,
  DayBoard,
  MonthGrid,
  READ_HELP,
  ScrollHint,
  ShellOutput,
  ShellPrompt,
  StatusLine,
  TitleBar,
  readCommands,
  useDayNav,
  useMoreBelow,
  useNow,
  useShell,
} from "@schedule/agenda/react";
import "@schedule/agenda/styles.css";

type Agenda = { blocks: Block[]; updatedAt: number | null };

/** How often an open page asks for the agenda again. */
const REFRESH_MS = 30_000;

/** Keeps an open page current, so a correction reaches people without a reload. */
function useAgenda(initial: Agenda | null) {
  const [agenda, setAgenda] = React.useState(initial);
  React.useEffect(() => {
    const refresh = async () => {
      const response = await fetch("/api/agenda").catch(() => null);
      if (response?.ok) setAgenda((await response.json()) as Agenda);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const timer = setInterval(() => void refresh(), REFRESH_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  return agenda;
}

/** The real Terminal title: the columns and lines that fit the window. */
function useTerminalSize() {
  const screen = React.useRef<HTMLElement>(null);
  const [size, setSize] = React.useState("80×24");
  React.useEffect(() => {
    const element = screen.current;
    if (!element) return;
    const measure = () => {
      const probe = document.createElement("span");
      probe.textContent = "0".repeat(10);
      probe.style.cssText = "position:absolute;visibility:hidden;white-space:pre";
      element.appendChild(probe);
      const width = probe.getBoundingClientRect().width / 10;
      probe.remove();
      const style = getComputedStyle(element);
      const room =
        element.clientWidth -
        parseFloat(style.paddingLeft) -
        parseFloat(style.paddingRight);
      const lines = element.clientHeight / parseFloat(style.lineHeight);
      setSize(`${Math.floor(room / width)}×${Math.floor(lines)}`);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { screen, size };
}

const TRY = ["now", "when", "week", "tomorrow", "help"];

export function AgendaSite({ initial }: { initial: Agenda | null }) {
  const agenda = useAgenda(initial);
  const now = useNow();
  const today = now === null ? null : dayOf(now);
  const nav = useDayNav(today);
  const [calendar, setCalendar] = React.useState({ open: false, month: "" });
  const { screen, size } = useTerminalSize();
  const more = useMoreBelow(screen);
  const blocks = agenda?.blocks ?? [];
  const day = nav.day ?? today ?? "";

  const toggleMonth = () =>
    setCalendar((current) => ({ open: !current.open, month: monthOf(day) }));
  const shell = useShell(
    () =>
      now === null || today === null
        ? { commands: {}, fallback: () => null }
        : readCommands({
            blocks,
            now,
            day,
            today,
            go: nav.go,
            toggleMonth,
            help: READ_HELP,
            shell: () => shell,
          }),
    { storageKey: "agenda-history" },
  );

  return (
    <div className="desk">
      {now === null ? null : <Clock now={now} />}
      <section className="window" aria-label="Agenda">
        <TitleBar>
          salles — agenda ◂ -zsh — <span>{size}</span>
        </TitleBar>
        <main className="screen" ref={screen}>
          {now === null || !today || !nav.day ? null : (
            <>
              <div className="view" aria-live="polite">
                <p className="dim">
                  {!agenda
                    ? "agenda: can't reach the server right now"
                    : agenda.updatedAt
                      ? `Last update: ${dayTitle(dayOf(agenda.updatedAt))} at ${clockAt(agenda.updatedAt)}`
                      : "No updates yet"}
                </p>
                <Command>agenda now</Command>
                <p>
                  <StatusLine status={statusAt(blocks, now)} />
                </p>
                <div className="gap" />
                <div className="dayhead">
                  <Command>agenda {dayTitle(day)}</Command>
                  <span className="keys">
                    <button type="button" className="key" onClick={() => nav.step(-1)}>
                      &larr; prev
                    </button>
                    <button type="button" className="key" onClick={() => nav.go(today)}>
                      today
                    </button>
                    <button type="button" className="key" onClick={() => nav.step(1)}>
                      next &rarr;
                    </button>
                    <button
                      type="button"
                      className="key"
                      aria-expanded={calendar.open}
                      onClick={toggleMonth}
                    >
                      month
                    </button>
                  </span>
                </div>
                {calendar.open ? (
                  <MonthGrid
                    month={calendar.month}
                    selected={day}
                    today={today}
                    blocks={blocks}
                    onPick={(picked) => {
                      setCalendar((current) => ({ ...current, open: false }));
                      nav.go(picked);
                    }}
                    onMonth={(delta) =>
                      setCalendar((current) => ({
                        ...current,
                        month: shiftMonth(current.month, delta),
                      }))
                    }
                  />
                ) : null}
                <DayBoard blocks={blocks} day={day} now={now} />
                <div className="dayfoot">
                  <span className="dim">times shown in your time zone</span>
                  <span className="try">
                    <span className="dim">try</span>
                    {TRY.map((name) => (
                      <button
                        key={name}
                        type="button"
                        className="cmdlink"
                        onClick={() => shell.run(name)}
                      >
                        {name}
                      </button>
                    ))}
                  </span>
                </div>
              </div>
              <ShellOutput shell={shell} />
              <ShellPrompt shell={shell} />
              <ScrollHint scroller={screen} more={more} />
            </>
          )}
        </main>
      </section>
    </div>
  );
}
