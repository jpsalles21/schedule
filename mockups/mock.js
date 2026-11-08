/*
 * Mockup base: sample data, rules and the screen the site and the admin share.
 * The product is only free or busy, across the 24 hours of a day. Whatever is not
 * busy is free. A block may have an optional type, because flights can run late.
 *
 * There is no place or time zone here. In the app, blocks are stored as instants,
 * and each viewer sees the times in their own device's time zone.
 */

/* The mockup is frozen at this moment, so the story makes sense. */
const TODAY = "2026-11-20";
const NOW = "10:40";
const STORAGE_KEY = "schedule-mockup-v7";
const FIRST_DAY = "2026-11-02";
const LAST_DAY = "2027-01-31";
const DAY_END = 1439; /* 23:59 */

const BLOCK_TYPES = {
  flight: { label: "flight", doing: "IN FLIGHT" },
  airport: { label: "airport", doing: "AT THE AIRPORT" },
  transit: { label: "transit", doing: "IN TRANSIT" },
};

const SEED = {
  updatedAt: "09:12",
  days: {
    "2026-11-16": { busy: [{ from: "09:00", to: "12:30" }, { from: "14:00", to: "18:00" }] },
    "2026-11-17": { busy: [{ from: "10:00", to: "11:00" }, { from: "15:00", to: "19:30" }] },
    "2026-11-18": { busy: [{ from: "06:00", to: "08:00", type: "airport" }, { from: "08:00", to: "13:30", type: "flight" }, { from: "13:30", to: "15:00", type: "transit" }] },
    "2026-11-19": { busy: [{ from: "09:00", to: "11:00" }, { from: "16:00", to: "17:30" }] },
    "2026-11-20": {
      busy: [
        { from: "10:00", to: "12:00" },
        { from: "14:00", to: "15:30" },
        { from: "16:00", to: "18:00", type: "airport" },
        { from: "18:00", to: "23:59", type: "flight" },
      ],
    },
    "2026-11-21": { busy: [{ from: "00:00", to: "04:30", type: "flight" }, { from: "04:30", to: "06:00", type: "transit" }, { from: "13:00", to: "15:00" }] },
    "2026-11-23": { busy: [{ from: "09:00", to: "12:00" }, { from: "13:00", to: "18:00" }] },
    "2026-11-24": { busy: [{ from: "08:00", to: "20:00" }] },
    "2026-11-25": { busy: [{ from: "09:00", to: "12:00" }] },
    "2026-11-27": { busy: [{ from: "05:00", to: "07:00", type: "airport" }, { from: "07:00", to: "13:00", type: "flight" }] },
  },
};

const newId = () => Math.random().toString(36).slice(2, 10);

/** Every block has an id, so it stays the same block while it is dragged. */
function withIds(state) {
  for (const day of Object.values(state.days))
    for (const block of day.busy) block.id ??= newId();
  return state;
}

function loadState() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return withIds(JSON.parse(saved));
  } catch {}
  return withIds(structuredClone(SEED));
}

function saveState(state) {
  state.updatedAt = NOW;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {}
}

function resetState() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {}
}

/** Anyone with the site open sees changes without reloading. In the app, this is a periodic refresh. */
function followChanges(state, render) {
  addEventListener("storage", (event) => {
    if (event.key !== STORAGE_KEY) return;
    for (const key of Object.keys(state)) delete state[key];
    Object.assign(state, loadState());
    render();
  });
}

/* Dates: YYYY-MM-DD strings, computed in UTC. */
const DAY_MS = 86_400_000;
const addDays = (iso, days) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
const fmt = (iso, options) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...options }).format(
    new Date(`${iso}T00:00:00Z`),
  );
const dayNumber = (iso) => Number(iso.slice(8));
const weekIndex = (iso) => new Date(`${iso}T00:00:00Z`).getUTCDay();
const weekdayShort = (iso) => fmt(iso, { weekday: "short" });
const monthShort = (iso) => fmt(iso, { month: "short" });
const dayLabel = (iso) => `${weekdayShort(iso)} ${String(dayNumber(iso)).padStart(2, "0")}`;

/** The week of a day, Monday to Sunday. */
function weekOf(iso) {
  const start = addDays(iso, -((weekIndex(iso) + 6) % 7));
  return Array.from({ length: 7 }, (_, index) => addDays(start, index));
}

function escapeHtml(text) {
  return String(text).replace(
    /[&<>"']/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char],
  );
}

/* Times: minutes since midnight. */
const toMinutes = (clock) => {
  const [hours, minutes] = clock.split(":").map(Number);
  return hours * 60 + minutes;
};
const toClock = (total) => {
  const hours = String(Math.floor(total / 60)).padStart(2, "0");
  return `${hours}:${String(total % 60).padStart(2, "0")}`;
};
const rangeText = (block) => `${toClock(block.from)}-${toClock(block.to)}`;

/* Agenda rules. */

/** The busy blocks of a day, in order and without overlaps. */
function blocksOf(state, iso) {
  const blocks = (state.days[iso]?.busy ?? [])
    .map((block, index) => ({
      index,
      id: block.id,
      type: block.type ?? null,
      from: toMinutes(block.from),
      to: toMinutes(block.to),
    }))
    .sort((left, right) => left.from - right.from);
  const clean = [];
  let cursor = 0;
  for (const block of blocks) {
    const from = Math.max(block.from, cursor);
    if (from >= block.to) continue;
    clean.push({ ...block, from });
    cursor = block.to;
  }
  return clean;
}

const blockName = (block) => BLOCK_TYPES[block.type]?.label ?? "busy";

/** What to say about right now. */
function nowStatus(state) {
  const minute = toMinutes(NOW);
  const blocks = blocksOf(state, TODAY);
  const current = blocks.find((block) => block.from <= minute && minute < block.to) ?? null;
  if (current)
    return {
      minute,
      block: current,
      free: false,
      tag: BLOCK_TYPES[current.type]?.doing ?? "BUSY",
      until: `until ${toClock(current.to)}`,
      note: current.type ? "may run late" : "",
    };
  const next = blocks.find((block) => block.from > minute);
  return {
    minute,
    block: null,
    free: true,
    tag: "FREE",
    until: next ? `until ${toClock(next.from)}` : "until the end of the day",
    note: "",
  };
}

/* Corrections, used by the admin. */
function setBlocks(state, iso, blocks) {
  if (blocks.length) state.days[iso] = { busy: blocks };
  else delete state.days[iso];
}

/** Free from a given time: the block that contains it ends there. */
function freeFrom(state, iso, minute) {
  setBlocks(
    state,
    iso,
    (state.days[iso]?.busy ?? [])
      .map((block) =>
        toMinutes(block.from) < minute && minute < toMinutes(block.to)
          ? { ...block, to: toClock(minute) }
          : block,
      )
      .filter((block) => toMinutes(block.from) !== minute),
  );
}

/** Opens a gap in the day, cutting or splitting whatever is in the way. */
function clearRange(state, iso, from, to) {
  const kept = [];
  for (const block of state.days[iso]?.busy ?? []) {
    const start = toMinutes(block.from);
    const end = toMinutes(block.to);
    if (end <= from || to <= start) {
      kept.push(block);
      continue;
    }
    if (start < from) kept.push({ ...block, to: toClock(from) });
    if (to < end) kept.push({ ...block, id: newId(), from: toClock(to) });
  }
  setBlocks(state, iso, kept);
}

/** A new busy block, merged with whatever touches it and has the same type. */
function addBusy(state, iso, from, to, type = null, id = newId()) {
  const blocks = [...(state.days[iso]?.busy ?? []), { id, from: toClock(from), to: toClock(to), type }]
    .map((block) => ({ ...block, from: toMinutes(block.from), to: toMinutes(block.to), type: block.type ?? null }))
    .sort((left, right) => left.from - right.from);
  const merged = [];
  for (const block of blocks) {
    const last = merged[merged.length - 1];
    if (last && last.type === block.type && block.from <= last.to) last.to = Math.max(last.to, block.to);
    else merged.push(block);
  }
  setBlocks(
    state,
    iso,
    merged.map((block) => ({
      id: block.id,
      from: toClock(block.from),
      to: toClock(block.to),
      ...(block.type ? { type: block.type } : {}),
    })),
  );
}

/* The screen: a terminal session. */
const PROMPT = '<span class="prompt">salles@macbook ~ %</span>';
const command = (text) => `<p>${PROMPT} ${text}</p>`;
const percent = (minute) => `${(minute / 1440) * 100}%`;

function statusLine(status) {
  const note = status.note ? ` <span class="dim">· ${status.note}</span>` : "";
  return `<span class="tag ${status.free ? "free" : ""}">${status.tag}</span> ${status.until}${note}`;
}

/** The rows of the grid: one row per type. */
const LANES = [
  { key: "free", label: "free" },
  { key: "busy", label: "busy" },
  { key: "airport", label: "airport" },
  { key: "flight", label: "flight" },
  { key: "transit", label: "transit" },
];

const laneOf = (block) => block.type ?? "busy";

/** The free slots: what is left of the 24 hours. */
function freeOf(state, day) {
  const free = [];
  let cursor = 0;
  for (const block of blocksOf(state, day)) {
    if (block.from > cursor) free.push({ from: cursor, to: block.from });
    cursor = block.to;
  }
  if (cursor < DAY_END) free.push({ from: cursor, to: DAY_END });
  return free;
}

/** The whole day, in order: free and busy. */
function timelineOf(state, day) {
  return [...freeOf(state, day).map((item) => ({ ...item, free: true })), ...blocksOf(state, day)].sort(
    (left, right) => left.from - right.from,
  );
}

const isPast = (item, day) => day < TODAY || (day === TODAY && item.to <= toMinutes(NOW));

/** The 24 hours, vertically. The height of each hour comes from the CSS. */
function verticalHours() {
  return Array.from({ length: 24 }, (_, hour) => `<span class="vhour" style="top:${(hour / 24) * 100}%">${String(hour).padStart(2, "0")}:00</span>`).join("");
}

function verticalNow(day) {
  return day === TODAY ? `<div class="vnow" style="top:${percent(toMinutes(NOW))}"><span>${NOW}</span></div>` : "";
}

function verticalBoardHtml(state, day) {
  const bars = timelineOf(state, day)
    .map((item) => {
      const key = item.free ? "free" : laneOf(item);
      const size = item.to - item.from;
      const name = LANES.find((lane) => lane.key === key).label;
      return `<div class="vbar ${key} ${isPast(item, day) ? "past" : ""}" style="--s:${percent(item.from)};--w:${percent(size)}"><span>${rangeText(item)} ${name}</span></div>`;
    })
    .join("");
  return `<div class="vboard">${verticalHours()}<div class="lane">${bars}</div>${verticalNow(day)}</div>`;
}

const dayTitle = (day) => `${weekdayShort(day)} ${monthShort(day)} ${dayNumber(day)}`;

function dayNav(day, calendarOpen) {
  return `<span class="keys">
      <button type="button" class="key" data-step="-1">&larr; prev</button>
      <button type="button" class="key" data-today>today</button>
      <button type="button" class="key" data-step="1">next &rarr;</button>
      <button type="button" class="key" data-cal-toggle aria-expanded="${calendarOpen}">month</button>
    </span>`;
}

/** The month, like the output of the cal command. */
function calHtml(state, ym, selected) {
  const first = `${ym}-01`;
  const cells = Array.from({ length: (weekIndex(first) + 6) % 7 }, () => "<span></span>");
  for (let day = first; day.slice(0, 7) === ym; day = addDays(day, 1)) {
    const inRange = FIRST_DAY <= day && day <= LAST_DAY;
    cells.push(
      `<button type="button" data-day="${day}" ${inRange ? "" : "disabled"} class="${day === TODAY ? "today" : ""} ${state.days[day] ? "has" : ""}" ${day === selected ? 'aria-current="date"' : ""}>${String(dayNumber(day)).padStart(2, " ")}</button>`,
    );
  }
  return `<div class="cal">
      <p class="cal-title">
        <button type="button" data-cal="-1" aria-label="Previous month">&lt;</button>
        <span>${fmt(first, { month: "long", year: "numeric" })}</span>
        <button type="button" data-cal="1" aria-label="Next month">&gt;</button>
      </p>
      <div class="cal-grid">${["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((name) => `<i>${name}</i>`).join("")}${cells.join("")}</div>
    </div>`;
}

/** The real Terminal title, with the columns and lines that fit the window. */
function fitTitle() {
  const screen = document.getElementById("screen");
  const probe = document.createElement("span");
  probe.textContent = "0".repeat(10);
  probe.style.cssText = "position:absolute;visibility:hidden;white-space:pre";
  screen.append(probe);
  const box = probe.getBoundingClientRect();
  probe.remove();
  const style = getComputedStyle(screen);
  const width = screen.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  const columns = Math.floor(width / (box.width / 10));
  const lines = Math.floor(screen.clientHeight / parseFloat(style.lineHeight));
  document.getElementById("size").textContent = `${columns}×${lines}`;
}

/* Navigation: arrow keys, swipe and direct link (#2026-11-23). */
function createDayNav(render, { keys = true } = {}) {
  const clamp = (iso) => (iso < FIRST_DAY ? FIRST_DAY : iso > LAST_DAY ? LAST_DAY : iso);
  const fromHash = () => {
    const hash = location.hash.slice(1);
    return /^\d{4}-\d{2}-\d{2}$/.test(hash) ? clamp(hash) : TODAY;
  };
  const nav = {
    day: fromHash(),
    go(iso) {
      const next = clamp(iso);
      if (next === nav.day) return;
      nav.day = next;
      history.replaceState(null, "", `#${next}`);
      render();
    },
    step: (delta) => nav.go(addDays(nav.day, delta)),
  };
  if (keys)
    addEventListener("keydown", (event) => {
      if (isTyping(event)) return;
      const moves = { ArrowLeft: -1, ArrowRight: 1 };
      if (moves[event.key]) {
        event.preventDefault();
        nav.step(moves[event.key]);
      }
    });
  let start = null;
  addEventListener(
    "touchstart",
    (event) => {
      const touch = event.touches[0];
      start = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
    },
    { passive: true },
  );
  addEventListener(
    "touchend",
    (event) => {
      if (!start) return;
      const touch = event.changedTouches[0];
      const x = touch.clientX - start.x;
      const y = touch.clientY - start.y;
      start = null;
      if (Math.abs(x) > 56 && Math.abs(x) > Math.abs(y) * 1.5) nav.step(x < 0 ? 1 : -1);
    },
    { passive: true },
  );
  return nav;
}

/* Clicks the site and the admin share: day and month. */
function handleDayClick(event, nav, calendar, repaint) {
  const target = event.target.closest("[data-day], [data-step], [data-today], [data-cal], [data-cal-toggle]");
  if (!target) return false;
  const data = target.dataset;
  if (data.day) {
    calendar.open = false;
    if (data.day === nav.day) repaint();
    else nav.go(data.day);
  } else if (data.step) nav.step(Number(data.step));
  else if ("today" in data) nav.go(TODAY);
  else if (data.cal) {
    calendar.month = shiftMonth(calendar.month, Number(data.cal));
    repaint();
  } else {
    calendar.open = !calendar.open;
    calendar.month = nav.day.slice(0, 7);
    repaint();
  }
  return true;
}

function shiftMonth(ym, delta) {
  const [year, month] = ym.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + delta, 1)).toISOString().slice(0, 7);
}

/* The command line: the same on the site and the admin. ------------------------ */

const WEEKDAY_NAMES = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTH_NAMES = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const nameIndex = (names, word) =>
  word.length >= 3 ? names.findIndex((name) => name.startsWith(word)) : -1;
const inCalendar = (iso) => FIRST_DAY <= iso && iso <= LAST_DAY;

/** True while the keyboard belongs to a field. An empty prompt lets the shortcuts through. */
function isTyping(event) {
  const field = event.target.closest?.("input, select, textarea");
  return Boolean(field) && !(field.id === "cmd" && !field.value);
}

function dateFrom(month, day) {
  const text = (year) => `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const years = [Number(TODAY.slice(0, 4)), Number(TODAY.slice(0, 4)) + 1];
  const options = years.map(text).filter((iso) => {
    const time = Date.parse(`${iso}T00:00:00Z`);
    return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === iso;
  });
  return options.find(inCalendar) ?? options[0] ?? null;
}

/** Reads a day: today, tomorrow, fri, nov 24, 24 nov, 11/24, 2026-11-24, +2. */
function parseDay(text, base = TODAY) {
  const words = text.toLowerCase().replaceAll(",", " ").split(/\s+/).filter(Boolean);
  if (words.length > 1 && nameIndex(WEEKDAY_NAMES, words[0]) >= 0) words.shift();
  if (words.length === 2) {
    const [first, second] = words;
    const month = nameIndex(MONTH_NAMES, first) >= 0 ? nameIndex(MONTH_NAMES, first) : nameIndex(MONTH_NAMES, second);
    const number = Number(month === nameIndex(MONTH_NAMES, first) ? second : first);
    return month >= 0 && Number.isInteger(number) ? dateFrom(month + 1, number) : null;
  }
  if (words.length !== 1) return null;
  const [word] = words;
  if (word === "today") return TODAY;
  if (word === "tomorrow") return addDays(TODAY, 1);
  if (word === "yesterday") return addDays(TODAY, -1);
  if (/^[+-]\d+$/.test(word)) return addDays(base, Number(word));
  if (/^\d{4}-\d{2}-\d{2}$/.test(word)) return Number.isNaN(Date.parse(`${word}T00:00:00Z`)) ? null : word;
  const slash = /^(\d{1,2})\/(\d{1,2})$/.exec(word);
  if (slash) return dateFrom(Number(slash[1]), Number(slash[2]));
  const weekday = nameIndex(WEEKDAY_NAMES, word);
  return weekday < 0 ? null : addDays(TODAY, (weekday - weekIndex(TODAY) + 7) % 7);
}

/** Reads a time: 11, 11:30, 1130, 9am, 5:30pm, now. */
function parseClock(text) {
  if (text === "now") return toMinutes(NOW);
  const match = /^(\d{1,2})(?::?(\d{2}))?(am|pm)?$/.exec(text);
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2] ?? 0);
  if (minutes > 59) return null;
  if (match[3]) {
    if (hours < 1 || hours > 12) return null;
    hours = (hours % 12) + (match[3] === "pm" ? 12 : 0);
  }
  if (hours === 24 && !minutes) return DAY_END;
  return hours > 23 ? null : hours * 60 + minutes;
}

/** Reads a range: 14-16, 14:00-15:30, 9am-5pm. */
function parseRange(text) {
  const parts = text.split("-");
  if (parts.length !== 2) return null;
  const from = parseClock(parts[0]);
  const to = parseClock(parts[1]);
  return from === null || to === null ? null : { from, to };
}

/** Reads a duration: 30, 30m, 1h, 1h30, 1.5h. */
function parseDuration(text) {
  const match = /^(?:(\d+(?:\.\d+)?)h)?(?:(\d+)(?:m|min)?)?$/.exec(text);
  if (!text || !match) return null;
  const total = Math.round(Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0));
  return total > 0 ? total : null;
}

/** Splits a range from the other words. "14 to 16" and "14 - 16" count as 14-16. */
function takeRange(words) {
  const tokens = words.join(" ").replace(/\s+(?:-|to)\s+/g, "-").split(" ").filter(Boolean);
  const index = tokens.findIndex((token) => parseRange(token));
  if (index < 0) return { range: null, rest: tokens };
  return { range: parseRange(tokens[index]), rest: tokens.filter((_, at) => at !== index) };
}

function durationText(item) {
  const size = (item.to === DAY_END ? 1440 : item.to) - item.from;
  const hours = Math.floor(size / 60);
  const minutes = size % 60;
  return hours ? `${hours}h${minutes ? String(minutes).padStart(2, "0") : ""}` : `${minutes}m`;
}

const count = (total, name) => `${total} ${name}${total === 1 ? "" : "s"}`;
const bad = (text) => `<span class="bad">${escapeHtml(text)}</span>`;
const slotText = (item) => `${rangeText(item)}  ${durationText(item).padEnd(6)}`;

function listFree(state, day) {
  const slots = freeOf(state, day);
  if (!slots.length) return [`${dayTitle(day)}: no free time`];
  return [
    `${dayTitle(day)}: ${count(slots.length, "free slot")}`,
    ...slots.map((item) => `<span class="ink-free">${slotText(item)}</span>`),
  ];
}

function listBusy(state, day) {
  const blocks = blocksOf(state, day);
  if (!blocks.length) return [`${dayTitle(day)}: free all day`];
  return [
    `${dayTitle(day)}: ${count(blocks.length, "busy block")}`,
    ...blocks.map((block) => `<span class="ink-${laneOf(block)}">${slotText(block)}${blockName(block)}</span>`),
  ];
}

/** The next free slot from now on, looking at later days when today is full. */
function nextFree(state) {
  const minute = toMinutes(NOW);
  for (let day = TODAY; day <= LAST_DAY; day = addDays(day, 1)) {
    const slot = freeOf(state, day).find((item) => day > TODAY || item.to > minute);
    if (slot) return { day, from: day === TODAY ? Math.max(slot.from, minute) : slot.from, to: slot.to };
  }
  return null;
}

function whenLines(state) {
  const slot = nextFree(state);
  if (!slot) return ["no free time left on the calendar"];
  if (slot.day === TODAY && slot.from === toMinutes(NOW)) return [`free now, until ${toClock(slot.to)}`];
  const day = slot.day === TODAY ? "today" : dayTitle(slot.day);
  return [`next free: ${day} at ${toClock(slot.from)}, for ${durationText(slot)}`];
}

const READ_HELP = [
  ["now", "free or busy right now"],
  ["when", "the next free slot"],
  ["free", "free slots on this day"],
  ["busy", "busy blocks on this day"],
  ["today", "go to today"],
  ["tomorrow", "go to tomorrow"],
  ["prev", "the day before"],
  ["next", "the day after"],
  ["day <date>", "fri, nov 24, 11/24, +2", "day "],
  ["month", "show or hide the calendar"],
  ["clear", "clear this output"],
  ["help", "list the commands"],
];

function helpRow([use, does, fill]) {
  const action = fill === undefined ? `data-run="${use}"` : `data-prefill="${escapeHtml(fill)}"`;
  return `<span class="helprow"><button type="button" class="cmdlink" ${action}>${escapeHtml(use)}</button><span class="dim">${escapeHtml(does)}</span></span>`;
}

const helpHtml = (rows) => `<div class="helpgrid">${rows.map(helpRow).join("")}</div>`;

function createShell({ state, nav, calendar, repaint, commands = {}, help = READ_HELP, hint = "", keepArrows = () => false }) {
  const form = document.getElementById("cmdline");
  const input = document.getElementById("cmd");
  const view = document.getElementById("cmd-view");
  const out = document.getElementById("out");
  const fine = matchMedia("(pointer: fine)");
  const past = [];
  let cursor = 0;

  const goTo = (iso) => {
    if (!inCalendar(iso)) return [bad(`agenda: ${dayTitle(iso)} is not on the calendar`)];
    nav.go(iso);
    return undefined;
  };

  const all = {
    help: () => [helpHtml(help)],
    now: () => [statusLine(nowStatus(state)), ...(nowStatus(state).free ? [] : whenLines(state))],
    when: () => whenLines(state),
    free: (args) => (args.length ? [bad("agenda: this terminal is read-only")] : listFree(state, nav.day)),
    busy: (args) => (args.length ? [bad("agenda: this terminal is read-only")] : listBusy(state, nav.day)),
    ls: () => listBusy(state, nav.day),
    today: () => goTo(TODAY),
    tomorrow: () => goTo(addDays(TODAY, 1)),
    yesterday: () => goTo(addDays(TODAY, -1)),
    next: () => goTo(addDays(nav.day, 1)),
    prev: () => goTo(addDays(nav.day, -1)),
    day(args) {
      if (!args.length) return ["usage: day &lt;date&gt;   fri, nov 24, 11/24, +2"];
      const iso = parseDay(args.join(" "), nav.day);
      return iso ? goTo(iso) : [bad(`agenda: can't read that date: ${args.join(" ")}`)];
    },
    month() {
      calendar.open = !calendar.open;
      calendar.month = nav.day.slice(0, 7);
      repaint();
    },
    clear() {},
    ...commands,
  };

  const paint = () => {
    const text = input.value;
    const at = input.selectionStart ?? text.length;
    view.innerHTML = `${escapeHtml(text.slice(0, at))}<span class="cursor">${escapeHtml(text[at] ?? " ")}</span>${escapeHtml(text.slice(at + 1))}${text ? "" : `<span class="ghost">${escapeHtml(hint)}</span>`}`;
  };

  const show = (line, lines) => {
    out.innerHTML = lines
      ? `<p>${PROMPT} ${escapeHtml(line)}</p>${lines.map((text) => (text.startsWith("<div") ? text : `<p>${text}</p>`)).join("")}`
      : "";
    out.scrollTop = out.scrollHeight;
    const screen = document.getElementById("screen");
    if (screen) screen.scrollTop = screen.scrollHeight;
  };

  function run(line) {
    const text = line.trim();
    if (!text) return;
    past.push(text);
    cursor = past.length;
    const words = text.toLowerCase().split(/\s+/);
    if (words[0] === "agenda") words.shift();
    if (!words.length) return show(text, [helpHtml(help)]);
    const [name, ...args] = words;
    if (Object.hasOwn(all, name)) return show(text, all[name](args));
    const iso = parseDay(words.join(" "), nav.day);
    if (iso) return show(text, goTo(iso));
    return show(text, [bad(`zsh: command not found: ${name}`)]);
  }

  function complete() {
    const word = input.value;
    if (!word || word.includes(" ")) return;
    const names = Object.keys(all).filter((name) => name.startsWith(word.toLowerCase()));
    if (names.length === 1) input.value = `${names[0]} `;
    else if (names.length > 1) show(word, [names.join("  ")]);
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const line = input.value;
    input.value = "";
    run(line);
    paint();
  });

  input.addEventListener("keydown", (event) => {
    if ((event.key === "ArrowUp" || event.key === "ArrowDown") && !(keepArrows() && !input.value)) {
      event.preventDefault();
      cursor = Math.max(0, Math.min(past.length, cursor + (event.key === "ArrowUp" ? -1 : 1)));
      input.value = past[cursor] ?? "";
      input.setSelectionRange(input.value.length, input.value.length);
      paint();
    } else if (event.key === "Tab" && input.value) {
      event.preventDefault();
      complete();
      paint();
    } else if (event.key === "Escape" && input.value) {
      input.value = "";
      paint();
    }
  });

  for (const type of ["input", "keyup", "click", "focus", "blur"]) input.addEventListener(type, paint);
  document.addEventListener("selectionchange", () => {
    if (document.activeElement === input) paint();
  });

  /* Commands on the screen are real: clicking one runs it, or starts it in the prompt. */
  document.addEventListener("click", (event) => {
    const link = event.target.closest("[data-run], [data-prefill]");
    if (link) {
      if (link.dataset.run) run(link.dataset.run);
      else {
        input.value = link.dataset.prefill;
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
        paint();
      }
      return;
    }
    if (!fine.matches || getSelection()?.toString()) return;
    if (!event.target.closest("a, button, input, select, textarea, label")) input.focus({ preventScroll: true });
  });

  /* Typing anywhere goes to the prompt, as in a real terminal. */
  addEventListener("keydown", (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.key.length !== 1 || event.key === " ") return;
    if (!event.target.closest?.("input, select, textarea")) input.focus();
  });

  paint();
  if (fine.matches) input.focus({ preventScroll: true });
  return { run };
}

/* The clock above the terminal. In the app it is the viewer's own time. Here it
 * starts at the story's moment, so it agrees with the terminal, and runs from there. */

function mountClock() {
  const clock = document.getElementById("clock");
  const started = Date.now();
  const day = `${fmt(TODAY, { weekday: "long" })}, ${fmt(TODAY, { month: "long", day: "numeric" })}`;
  clock.innerHTML = `<span class="clock-day">${day}</span><span class="clock-time" id="clock-time"></span>`;
  const paint = () => {
    const time = toClock((toMinutes(NOW) + Math.floor((Date.now() - started) / 60_000)) % 1440);
    document.getElementById("clock-time").textContent = time;
    clock.setAttribute("aria-label", `${day}, ${time}`);
  };
  paint();
  setInterval(paint, 1000);
}

addEventListener("DOMContentLoaded", mountClock);
