"use client";

import * as React from "react";
import {
  clockAt,
  dayOf,
  dayTitle,
  isLanguage,
  monthOf,
  shiftMonth,
  statusAt,
  type Block,
  type Language,
} from "@schedule/agenda";
import {
  Clock,
  Command,
  DayBoard,
  LanguageContext,
  MonthGrid,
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

const LANGUAGE_KEY = "agenda-language";

/** Everything the page says outside the commands. */
const TEXT = {
  en: {
    unreachable: "agenda: can't reach the server right now",
    lastUpdate: (day: string, time: string) => `Last update: ${day} at ${time}`,
    noUpdates: "No updates yet",
    now: "agenda now",
    prev: "← prev",
    today: "today",
    next: "next →",
    month: "month",
    zone: "times shown in your time zone",
    try: "try",
    tries: ["now", "when", "week", "tomorrow", "help"],
    language: "Language",
  },
  pt: {
    unreachable: "agenda: sem conexão com o servidor agora",
    lastUpdate: (day: string, time: string) => `Última atualização: ${day} às ${time}`,
    noUpdates: "Nenhuma atualização ainda",
    now: "agenda agora",
    prev: "← anterior",
    today: "hoje",
    next: "próximo →",
    month: "mês",
    zone: "horários no seu fuso",
    try: "experimente",
    tries: ["agora", "quando", "semana", "amanha", "ajuda"],
    language: "Idioma",
  },
};

/**
 * English unless the viewer picks Portuguese. The choice stays in this browser and
 * is never guessed from the device or its region.
 */
function useLanguageChoice() {
  const [language, setLanguage] = React.useState<Language>("en");
  React.useEffect(() => {
    try {
      const saved = localStorage.getItem(LANGUAGE_KEY);
      if (isLanguage(saved)) setLanguage(saved);
    } catch {}
  }, []);
  React.useEffect(() => {
    document.documentElement.lang = language === "pt" ? "pt-BR" : "en";
  }, [language]);
  const choose = (next: Language) => {
    setLanguage(next);
    try {
      localStorage.setItem(LANGUAGE_KEY, next);
    } catch {}
  };
  return [language, choose] as const;
}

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

export function AgendaSite({ initial }: { initial: Agenda | null }) {
  const agenda = useAgenda(initial);
  const now = useNow();
  const today = now === null ? null : dayOf(now);
  const nav = useDayNav(today);
  const [calendar, setCalendar] = React.useState({ open: false, month: "" });
  const { screen, size } = useTerminalSize();
  const [language, setLanguage] = useLanguageChoice();
  const text = TEXT[language];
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
            shell: () => shell,
            language,
            onLanguage: setLanguage,
          }),
    { storageKey: "agenda-history" },
  );

  return (
    <LanguageContext.Provider value={language}>
      <div className="desk">
        {now === null ? null : <Clock now={now} />}
        <section className="window" aria-label="Agenda">
          <TitleBar
            aside={
              <span className="langs" role="group" aria-label={text.language}>
                {(["en", "pt"] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={language === option}
                    onClick={() => setLanguage(option)}
                  >
                    {option}
                  </button>
                ))}
              </span>
            }
          >
            salles — agenda ◂ -zsh — <span>{size}</span>
          </TitleBar>
          <main className="screen" ref={screen}>
            {now === null || !today || !nav.day ? null : (
              <>
                <div className="view" aria-live="polite">
                  <p className="dim">
                    {!agenda
                      ? text.unreachable
                      : agenda.updatedAt
                        ? text.lastUpdate(
                            dayTitle(dayOf(agenda.updatedAt), language),
                            clockAt(agenda.updatedAt),
                          )
                        : text.noUpdates}
                  </p>
                  <Command>{text.now}</Command>
                  <p>
                    <StatusLine status={statusAt(blocks, now, language)} />
                  </p>
                  <div className="gap" />
                  <div className="dayhead">
                    <Command>agenda {dayTitle(day, language)}</Command>
                    <span className="keys">
                      <button
                        type="button"
                        className="key"
                        onClick={() => nav.step(-1)}
                      >
                        {text.prev}
                      </button>
                      <button
                        type="button"
                        className="key"
                        onClick={() => nav.go(today)}
                      >
                        {text.today}
                      </button>
                      <button type="button" className="key" onClick={() => nav.step(1)}>
                        {text.next}
                      </button>
                      <button
                        type="button"
                        className="key"
                        aria-expanded={calendar.open}
                        onClick={toggleMonth}
                      >
                        {text.month}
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
                    <span className="dim">{text.zone}</span>
                    <span className="try">
                      <span className="dim">{text.try}</span>
                      {text.tries.map((name) => (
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
    </LanguageContext.Provider>
  );
}
