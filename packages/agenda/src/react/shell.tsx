"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { closest, commonPrefix } from "../complete";
import { plain } from "../language";
import { PROMPT } from "./board";

export type Output = ReactNode[] | void;
export type Commands = Record<string, (args: string[]) => Output>;

/** What the shell itself says, in the page's language. */
export type ShellText = {
  notFound: (name: string) => string;
  didYouMean: string;
  noPrevious: string;
};

const ENGLISH: ShellText = {
  notFound: (name) => `zsh: command not found: ${name}`,
  didYouMean: "did you mean",
  noPrevious: "zsh: no previous command",
};

export type ShellSetup = {
  commands: Commands;
  /** The names offered for completion and typos. All the commands when left out. */
  names?: string[];
  text?: ShellText;
  /** Runs what is not a command. Answers with lines, or `null` when it means nothing. */
  fallback: (words: string[]) => Output | null;
  hint?: string;
  /** ↑ and ↓ belong to something else right now. */
  keepArrows?: boolean;
  /** Words that can come next, given the words already typed. */
  complete?: (words: string[]) => string[];
  /** What usually follows a command, filled in from what is on screen: "12:00-13:00". */
  suggest?: (name: string) => string | null;
};

const HISTORY_SIZE = 100;

function loadHistory(key: string): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(saved) ? saved.filter((line) => typeof line === "string") : [];
  } catch {
    return [];
  }
}

function saveHistory(key: string, lines: string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(lines.slice(-HISTORY_SIZE)));
  } catch {}
}

/**
 * A working prompt. It suggests the rest of a line as you type (Tab or → takes it),
 * completes words, walks and keeps the history, runs commands shown on screen when
 * clicked, and typing anywhere lands here, as in a real terminal.
 * The setup is read when it is needed, so commands always see the latest state.
 */
export function useShell(
  setup: () => ShellSetup,
  { storageKey }: { storageKey: string },
) {
  const latest = useRef(setup);
  latest.current = setup;
  const input = useRef<HTMLInputElement>(null);
  const past = useRef<string[]>([]);
  const cursor = useRef(0);
  const [value, setValue] = useState("");
  const [caret, setCaret] = useState(0);
  const [output, setOutput] = useState<{ line: string; lines: ReactNode[] } | null>(
    null,
  );

  const show = (line: string, lines: Output) => {
    setOutput(lines ? { line, lines } : null);
    requestAnimationFrame(() => {
      const box = input.current?.closest(".screen");
      if (box) box.scrollTop = box.scrollHeight;
    });
  };

  const set = (next: string) => {
    setValue(next);
    setCaret(next.length);
  };

  const fill = (text: string) => {
    set(text);
    input.current?.focus();
  };

  const remember = (line: string) => {
    if (past.current.at(-1) !== line) past.current.push(line);
    past.current = past.current.slice(-HISTORY_SIZE);
    cursor.current = past.current.length;
    saveHistory(storageKey, past.current);
  };

  const run = (raw: string) => {
    let line = raw.trim();
    if (!line) return;
    const { commands, fallback, names, text = ENGLISH } = latest.current();
    if (line === "!!") {
      const last = past.current.at(-1);
      if (!last) return show(line, [<span className="bad">{text.noPrevious}</span>]);
      line = last;
    }
    remember(line);
    // Case and accents don't matter: "Amanhã" runs "amanha".
    const words = plain(line).split(/\s+/);
    if (words[0] === "agenda") words.shift();
    const name = words[0] ?? "help";
    const command = Object.hasOwn(commands, name) ? commands[name] : null;
    if (command) return show(line, command(words.slice(1)));
    const answer = fallback(words);
    if (answer !== null) return show(line, answer);
    const meant = closest(name, names ?? Object.keys(commands));
    show(line, [
      <span className="bad">{text.notFound(name)}</span>,
      ...(meant
        ? [
            <span className="dim">
              {text.didYouMean}{" "}
              <button
                type="button"
                className="cmdlink"
                onClick={() => fill(`${meant} `)}
              >
                {meant}
              </button>
              ?
            </span>,
          ]
        : []),
    ]);
  };

  /* Completion: the words that fit where the cursor is, and the rest of the line. */
  const atEnd = caret === value.length;
  const tokens = plain(value).split(" ");
  const current = tokens.at(-1) ?? "";
  const before = tokens.slice(0, -1).filter(Boolean);
  const typed = before[0] === "agenda" ? before.slice(1) : before;
  const options = latest.current();
  const pool = typed.length
    ? (options.complete?.(typed) ?? [])
    : (options.names ?? Object.keys(options.commands));
  const candidates = atEnd
    ? [...new Set(pool)].filter((word) => word.startsWith(current) && word !== current)
    : [];
  const ghost = (() => {
    if (!atEnd || !value.trim()) return "";
    // Typing a command: finish its name and suggest what usually follows it.
    if (!typed.length) {
      const exact = Object.hasOwn(options.commands, current);
      const name = exact ? current : candidates.length === 1 ? candidates[0] : null;
      if (name) {
        const rest = options.suggest?.(name);
        return `${name.slice(current.length)}${rest ? ` ${rest}` : ""}`;
      }
    }
    // A command and a space: suggest what follows it, from what is on screen.
    if (typed.length === 1 && !current && typed[0]) {
      const rest = options.suggest?.(typed[0]);
      if (rest) return rest;
    }
    const earlier = [...past.current]
      .reverse()
      .find((line) => line.startsWith(value) && line.length > value.length);
    if (earlier) return earlier.slice(value.length);
    return current && candidates[0] ? candidates[0].slice(current.length) : "";
  })();

  function complete() {
    const base = value.slice(0, value.length - current.length);
    if (candidates.length === 1) return set(`${base}${candidates[0]} `);
    if (candidates.length > 1) {
      const shared = commonPrefix(candidates);
      if (shared.length > current.length) return set(`${base}${shared}`);
      if (!ghost) return show(value, [candidates.join("  ")]);
    }
    if (ghost) set(value + ghost);
  }

  useEffect(() => {
    past.current = loadHistory(storageKey);
    cursor.current = past.current.length;
  }, [storageKey]);

  useEffect(() => {
    const fine = matchMedia("(pointer: fine)");
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key.length !== 1 || event.key === " ") return;
      const target = event.target as Element | null;
      if (!target?.closest?.("input, select, textarea")) input.current?.focus();
    };
    const onClick = (event: MouseEvent) => {
      if (!fine.matches || getSelection()?.toString()) return;
      const target = event.target as Element | null;
      if (target?.closest?.("a, button, input, select, textarea, label, [data-bar]"))
        return;
      input.current?.focus({ preventScroll: true });
    };
    const onSelection = () => {
      if (document.activeElement === input.current)
        setCaret(input.current?.selectionStart ?? 0);
    };
    addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    document.addEventListener("selectionchange", onSelection);
    return () => {
      removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClick);
      document.removeEventListener("selectionchange", onSelection);
    };
  }, []);

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    const arrow = event.key === "ArrowUp" || event.key === "ArrowDown";
    const field = event.currentTarget;
    if (arrow && !(latest.current().keepArrows && !value)) {
      event.preventDefault();
      const step = event.key === "ArrowUp" ? -1 : 1;
      cursor.current = Math.max(
        0,
        Math.min(past.current.length, cursor.current + step),
      );
      set(past.current[cursor.current] ?? "");
    } else if (event.key === "Tab" && value) {
      event.preventDefault();
      complete();
    } else if (event.key === "ArrowRight" && ghost && atEnd) {
      event.preventDefault();
      set(value + ghost);
    } else if (event.key === "Escape" && value) {
      set("");
    } else if (
      event.ctrlKey &&
      event.key.toLowerCase() === "c" &&
      field.selectionStart === field.selectionEnd
    ) {
      // As in a terminal: drop the line and show that it was cancelled.
      event.preventDefault();
      show(`${value}^C`, []);
      set("");
    }
  };

  return {
    run,
    fill,
    output,
    value,
    caret,
    ghost,
    hint: () => latest.current().hint ?? "",
    history: () => [...past.current],
    input,
    onKeyDown,
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      setValue(event.target.value);
      setCaret(event.target.selectionStart ?? event.target.value.length);
    },
    submit: (event: React.FormEvent) => {
      event.preventDefault();
      const line = value;
      set("");
      run(line);
    },
  };
}

export type Shell = ReturnType<typeof useShell>;

export function ShellOutput({ shell }: { shell: Shell }) {
  if (!shell.output) return null;
  return (
    <div className="out" aria-live="polite">
      <p>
        <span className="prompt">{PROMPT}</span> {shell.output.line}
      </p>
      {shell.output.lines.map((line, index) => (
        <div key={index}>{line}</div>
      ))}
    </div>
  );
}

export function ShellPrompt({ shell }: { shell: Shell }) {
  const { value, caret, input, ghost } = shell;
  // The prompt appears once the page knows the time zone, so it takes focus here.
  // Not on touch screens, where focus would open the keyboard.
  useEffect(() => {
    if (matchMedia("(pointer: fine)").matches)
      input.current?.focus({ preventScroll: true });
  }, [input]);
  return (
    <form className="cmdline" autoComplete="off" onSubmit={shell.submit}>
      <span className="prompt">{PROMPT}</span>
      <label className="cmdbox">
        <input
          ref={shell.input}
          data-shell=""
          type="text"
          enterKeyHint="go"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          aria-label="Command"
          value={value}
          onChange={shell.onChange}
          onKeyDown={shell.onKeyDown}
        />
        <span className="cmdview" aria-hidden="true">
          {value.slice(0, caret)}
          <span className="cursor">{value[caret] ?? ghost[0] ?? " "}</span>
          {value.slice(caret + 1)}
          {value ? (
            ghost ? (
              <span className="suggestion">
                {caret === value.length ? ghost.slice(1) : ghost}
              </span>
            ) : null
          ) : (
            <span className="ghost">{shell.hint()}</span>
          )}
        </span>
      </label>
    </form>
  );
}
