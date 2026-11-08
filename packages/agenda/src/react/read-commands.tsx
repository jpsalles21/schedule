"use client";

import type { ReactNode } from "react";
import {
  addDays,
  clockAt,
  dayTitle,
  inCalendar,
  mondayOf,
  type Day,
} from "../calendar";
import { DAY_WORDS, DAY_WORDS_PT } from "../complete";
import { isLanguage, type Language } from "../language";
import { parseDay } from "../parse";
import {
  blockName,
  freeOn,
  laneOf,
  nextFreeText,
  rangeText,
  segmentsOn,
  slotDuration,
  statusAt,
  type Block,
  type Slot,
} from "../rules";
import { StatusLine } from "./board";
import type { Commands, Output, Shell, ShellText } from "./shell";

export type HelpRow = {
  use: string;
  does: string;
  /** Text to leave in the prompt. Without it, clicking runs the command. */
  fill?: string;
};

/** Portuguese names for the commands that read. They run the English ones. */
const PT_NAMES: Record<string, string> = {
  agora: "now",
  quando: "when",
  semana: "week",
  livre: "free",
  ocupado: "busy",
  hoje: "today",
  amanha: "tomorrow",
  ontem: "yesterday",
  anterior: "prev",
  proximo: "next",
  dia: "day",
  mes: "month",
  data: "date",
  historico: "history",
  limpar: "clear",
  ajuda: "help",
  idioma: "lang",
};

const COPY = {
  en: {
    help: [
      { use: "now", does: "free or busy right now" },
      { use: "when", does: "the next free slot" },
      { use: "week", does: "the whole week, day by day" },
      { use: "free", does: "free slots on this day" },
      { use: "busy", does: "busy blocks on this day" },
      { use: "today", does: "go to today" },
      { use: "tomorrow", does: "go to tomorrow" },
      { use: "prev", does: "the day before" },
      { use: "next", does: "the day after" },
      { use: "day <day>", does: "fri, 27/11, nov 27, +2", fill: "day " },
      { use: "month", does: "show or hide the calendar" },
      { use: "date", does: "the date, time and time zone here" },
      { use: "history", does: "the commands you ran" },
      { use: "clear", does: "clear this output" },
      { use: "help", does: "list the commands" },
    ] as HelpRow[],
    languageRow: { use: "lang pt", does: "mudar para português" } as HelpRow,
    keys: "tab completes · → takes the suggestion · ↑↓ history · !! runs the last one · ctrl+c cancels",
    usageDay: ["usage: day <day>", "  day fri · day 27/11 · day nov 27 · day +2"],
    readOnly: "agenda: this terminal is read-only",
    notOnCalendar: (day: string) => `agenda: ${day} is not on the calendar`,
    cantRead: (text: string) => `agenda: can't read that date: ${text}`,
    noCommands: "no commands yet",
    noFree: "no free time",
    freeAllDay: "free all day",
    freeSlots: (total: number) => `${total} free slot${total === 1 ? "" : "s"}`,
    busyBlocks: (total: number) => `${total} busy block${total === 1 ? "" : "s"}`,
    languageNow: "language: english · lang pt switches to Portuguese",
    languageSet: "language: english",
    languageUsage: "usage: lang en · lang pt",
    dayWords: DAY_WORDS,
    nextDay: "tomorrow",
    shell: {
      notFound: (name: string) => `zsh: command not found: ${name}`,
      didYouMean: "did you mean",
      noPrevious: "zsh: no previous command",
    } as ShellText,
  },
  pt: {
    help: [
      { use: "agora", does: "livre ou ocupado agora" },
      { use: "quando", does: "o próximo horário livre" },
      { use: "semana", does: "a semana inteira, dia a dia" },
      { use: "livre", does: "horários livres neste dia" },
      { use: "ocupado", does: "blocos ocupados neste dia" },
      { use: "hoje", does: "ir para hoje" },
      { use: "amanha", does: "ir para amanhã" },
      { use: "anterior", does: "o dia anterior" },
      { use: "proximo", does: "o dia seguinte" },
      { use: "dia <dia>", does: "sex, 27/11, 27 nov, +2", fill: "dia " },
      { use: "mes", does: "mostrar ou esconder o calendário" },
      { use: "data", does: "a data, a hora e o fuso daqui" },
      { use: "historico", does: "os comandos que você usou" },
      { use: "limpar", does: "limpar esta saída" },
      { use: "ajuda", does: "listar os comandos" },
    ] as HelpRow[],
    languageRow: { use: "idioma en", does: "switch to English" } as HelpRow,
    keys: "tab completa · → aceita a sugestão · ↑↓ histórico · !! repete o último · ctrl+c cancela",
    usageDay: ["uso: dia <dia>", "  dia sex · dia 27/11 · dia 27 nov · dia +2"],
    readOnly: "agenda: este terminal é só de leitura",
    notOnCalendar: (day: string) => `agenda: ${day} não está no calendário`,
    cantRead: (text: string) => `agenda: não entendi essa data: ${text}`,
    noCommands: "nenhum comando ainda",
    noFree: "nenhum horário livre",
    freeAllDay: "livre o dia todo",
    freeSlots: (total: number) =>
      `${total} horário${total === 1 ? "" : "s"} livre${total === 1 ? "" : "s"}`,
    busyBlocks: (total: number) =>
      `${total} bloco${total === 1 ? "" : "s"} ocupado${total === 1 ? "" : "s"}`,
    languageNow: "idioma: português · idioma en volta para o inglês",
    languageSet: "idioma: português",
    languageUsage: "uso: idioma en · idioma pt",
    dayWords: DAY_WORDS_PT,
    nextDay: "amanha",
    shell: {
      notFound: (name: string) => `zsh: comando não encontrado: ${name}`,
      didYouMean: "você quis dizer",
      noPrevious: "zsh: nenhum comando anterior",
    } as ShellText,
  },
};

/** The help of the site, in its language. */
export const READ_HELP = COPY.en.help;
export const shellText = (language: Language) => COPY[language].shell;

export const Bad = ({ children }: { children: ReactNode }) => (
  <span className="bad">{children}</span>
);

function SlotLine({ slot, name, lane }: { slot: Slot; name?: string; lane: string }) {
  return (
    <span className={`ink-${lane}`}>
      {rangeText(slot)}
      {"  "}
      {slotDuration(slot).padEnd(6)}
      {name}
    </span>
  );
}

export function listFree(
  blocks: Block[],
  day: Day,
  language: Language = "en",
): ReactNode[] {
  const copy = COPY[language];
  const slots = freeOn(blocks, day);
  if (!slots.length) return [`${dayTitle(day, language)}: ${copy.noFree}`];
  return [
    `${dayTitle(day, language)}: ${copy.freeSlots(slots.length)}`,
    ...slots.map((slot) => <SlotLine slot={slot} lane="free" />),
  ];
}

export function listBusy(
  blocks: Block[],
  day: Day,
  language: Language = "en",
): ReactNode[] {
  const copy = COPY[language];
  const segments = segmentsOn(blocks, day);
  if (!segments.length) return [`${dayTitle(day, language)}: ${copy.freeAllDay}`];
  return [
    `${dayTitle(day, language)}: ${copy.busyBlocks(segments.length)}`,
    ...segments.map((segment) => (
      <SlotLine
        slot={segment}
        lane={laneOf(segment.block)}
        name={blockName(segment.block, language)}
      />
    )),
  ];
}

/** Each day of the week, with its busy blocks. Clicking a day opens it. */
function weekLines(
  blocks: Block[],
  day: Day,
  today: Day,
  go: (day: Day) => void,
  language: Language,
) {
  const monday = mondayOf(day);
  const days = Array.from({ length: 7 }, (_, index) => addDays(monday, index));
  return [
    <div className="weekgrid">
      {days.map((item) => {
        const segments = segmentsOn(blocks, item);
        return (
          <span key={item} className="weekrow">
            <button
              type="button"
              className="cmdlink"
              aria-current={item === today ? "date" : undefined}
              onClick={() => go(item)}
            >
              {dayTitle(item, language)}
            </button>
            <span>
              {segments.length ? (
                segments.map((segment, index) => (
                  <span key={segment.block.id}>
                    {index ? ", " : ""}
                    <span className={`ink-${laneOf(segment.block)}`}>
                      {rangeText(segment)}
                      {segment.block.type
                        ? ` ${blockName(segment.block, language)}`
                        : ""}
                    </span>
                  </span>
                ))
              ) : (
                <span className="ink-free">{COPY[language].freeAllDay}</span>
              )}
            </span>
          </span>
        );
      })}
    </div>,
  ];
}

function zoneText(now: number): string {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const offset =
    new Intl.DateTimeFormat("en-US", { timeZoneName: "shortOffset" })
      .formatToParts(now)
      .find((part) => part.type === "timeZoneName")?.value ?? "";
  return `${zone}${offset ? ` (${offset})` : ""}`;
}

export function HelpGrid({
  rows,
  shell,
  language = "en",
}: {
  rows: HelpRow[];
  shell: Shell;
  language?: Language;
}) {
  return (
    <div className="helpgrid">
      {rows.map((row) => (
        <span key={row.use} className="helprow">
          <button
            type="button"
            className="cmdlink"
            onClick={() =>
              row.fill === undefined ? shell.run(row.use) : shell.fill(row.fill)
            }
          >
            {row.use}
          </button>
          <span className="dim">{row.does}</span>
        </span>
      ))}
      <span className="helpkeys dim">{COPY[language].keys}</span>
    </div>
  );
}

/** The commands that only read, the same on the site and the admin. */
export function readCommands({
  blocks,
  now,
  day,
  today,
  go,
  toggleMonth,
  help,
  shell,
  language = "en",
  onLanguage,
}: {
  blocks: Block[];
  now: number;
  day: Day;
  today: Day;
  go: (day: Day) => void;
  toggleMonth: () => void;
  /** The rows of `help`. The site's own, in its language, when left out. */
  help?: HelpRow[];
  shell: () => Shell;
  language?: Language;
  /** Offers `lang` to switch language. Only the public site does. */
  onLanguage?: (language: Language) => void;
}): {
  commands: Commands;
  names: string[];
  fallback: (words: string[]) => Output | null;
  complete: (words: string[]) => string[];
  suggest: (name: string) => string | null;
  text: ShellText;
} {
  const copy = COPY[language];
  const rows = help ?? [...copy.help, ...(onLanguage ? [copy.languageRow] : [])];
  const goTo = (target: Day): Output => {
    if (!inCalendar(target, today))
      return [<Bad>{copy.notOnCalendar(dayTitle(target, language))}</Bad>];
    go(target);
  };
  const readOnly = () => [<Bad>{copy.readOnly}</Bad>];
  const english: Commands = {
    help: () => [<HelpGrid rows={rows} shell={shell()} language={language} />],
    now: () => {
      const status = statusAt(blocks, now, language);
      return [
        <StatusLine status={status} />,
        ...(status.free ? [] : [nextFreeText(blocks, now, language)]),
      ];
    },
    when: () => [nextFreeText(blocks, now, language)],
    week: () => weekLines(blocks, day, today, go, language),
    date: () => [`${dayTitle(today, language)} ${clockAt(now)} · ${zoneText(now)}`],
    whoami: () => ["salles"],
    history: () => {
      const lines = shell().history().slice(-20);
      if (!lines.length) return [copy.noCommands];
      return lines.map((line, index) => (
        <span>
          <span className="dim">{String(index + 1).padStart(3)} </span>
          <button type="button" className="cmdlink" onClick={() => shell().fill(line)}>
            {line}
          </button>
        </span>
      ));
    },
    free: (args) => (args.length ? readOnly() : listFree(blocks, day, language)),
    busy: (args) => (args.length ? readOnly() : listBusy(blocks, day, language)),
    ls: () => listBusy(blocks, day, language),
    today: () => goTo(today),
    tomorrow: () => goTo(addDays(today, 1)),
    yesterday: () => goTo(addDays(today, -1)),
    next: () => goTo(addDays(day, 1)),
    prev: () => goTo(addDays(day, -1)),
    day: (args) => {
      if (!args.length)
        return copy.usageDay.map((line) => <span className="dim">{line}</span>);
      const target = parseDay(args.join(" "), today, day);
      return target ? goTo(target) : [<Bad>{copy.cantRead(args.join(" "))}</Bad>];
    },
    month: () => toggleMonth(),
    clear: () => undefined,
    ...(onLanguage
      ? {
          lang: (args: string[]) => {
            if (!args.length) return [copy.languageNow];
            const choice =
              { english: "en", ingles: "en", portugues: "pt", portuguese: "pt" }[
                args[0] ?? ""
              ] ?? args[0];
            if (!isLanguage(choice))
              return [<span className="dim">{copy.languageUsage}</span>];
            onLanguage(choice);
            return [COPY[choice].languageSet];
          },
        }
      : {}),
  };
  // The Portuguese names only on the site, where the language can change.
  const commands: Commands = { ...english };
  if (onLanguage)
    for (const [name, target] of Object.entries(PT_NAMES)) {
      const run = english[target];
      if (run) commands[name] = run;
    }
  const own =
    onLanguage && language === "pt" ? Object.keys(PT_NAMES) : Object.keys(english);
  return {
    commands,
    names: own.filter((name) => Object.hasOwn(commands, name)),
    fallback: (words) => {
      const target = parseDay(words.join(" "), today, day);
      return target ? (goTo(target) ?? undefined) : null;
    },
    complete: (words) =>
      (words[0] === "day" || words[0] === "dia") && words.length === 1
        ? copy.dayWords
        : [],
    suggest: (name) => (name === "day" || name === "dia" ? copy.nextDay : null),
    text: copy.shell,
  };
}
