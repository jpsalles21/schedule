/*
 * Base dos mockups: dados de exemplo e regras da agenda. Cada direção visual
 * desenha o próprio dia em cima disto.
 *
 * O produto é só livre ou ocupado. Dentro do horário disponível, o que não está
 * ocupado é livre. Os blocos ficam em horário local da cidade, e o que importa
 * é poder corrigir o dia em dois toques quando algo acaba antes ou atrasa.
 */

/* O mockup fica parado neste instante, em horário local, para a história fazer sentido. */
const TODAY = "2026-11-20";
const NOW = "10:40";
const STORAGE_KEY = "schedule-mockup-v4";

const FULL = [{ from: "08:00", to: "22:00" }];

const SEED = {
  updatedAt: "09:12",
  window: { from: "08:00", to: "22:00" },
  stops: [
    { id: "poa", city: "Porto Alegre", tz: "America/Sao_Paulo", from: "2026-11-01", to: "2026-11-09" },
    { id: "lis", city: "Lisboa", tz: "Europe/Lisbon", from: "2026-11-10", to: "2026-11-18" },
    { id: "mad", city: "Madrid", tz: "Europe/Madrid", from: "2026-11-19", to: "2026-11-26" },
    { id: "bcn", city: "Barcelona", tz: "Europe/Madrid", from: "2026-11-27", to: "2026-12-04" },
    { id: "rom", city: "Roma", tz: "Europe/Rome", from: "2026-12-05", to: "2026-12-15" },
    { id: "vol", city: "Porto Alegre", tz: "America/Sao_Paulo", from: "2026-12-16", to: "2026-12-31" },
  ],
  days: {
    "2026-11-04": { busy: FULL },
    "2026-11-05": { busy: [{ from: "09:00", to: "18:00" }] },
    "2026-11-09": { busy: [{ from: "08:00", to: "20:00" }] },
    "2026-11-12": { busy: [{ from: "20:00", to: "22:00" }] },
    "2026-11-13": { busy: FULL },
    "2026-11-18": { busy: [{ from: "08:00", to: "16:00" }] },
    "2026-11-19": { busy: [{ from: "09:00", to: "11:00" }, { from: "16:00", to: "17:30" }] },
    "2026-11-20": {
      busy: [
        { from: "10:00", to: "12:00" },
        { from: "14:00", to: "15:30" },
        { from: "19:00", to: "20:30" },
      ],
    },
    "2026-11-21": { busy: [{ from: "08:00", to: "09:30" }] },
    "2026-11-23": { busy: [{ from: "13:00", to: "18:00" }] },
    "2026-11-24": { busy: FULL },
    "2026-11-25": { busy: [{ from: "09:00", to: "12:00" }] },
    "2026-11-26": { busy: [{ from: "08:00", to: "15:00" }] },
    "2026-12-01": { busy: FULL },
    "2026-12-02": { busy: [{ from: "14:00", to: "16:00" }] },
    "2026-12-04": { busy: [{ from: "08:00", to: "14:00" }] },
    "2026-12-08": { busy: [{ from: "09:00", to: "18:00" }] },
    "2026-12-09": { busy: [{ from: "10:00", to: "13:00" }] },
    "2026-12-10": { busy: FULL },
    "2026-12-15": { busy: [{ from: "08:00", to: "18:00" }] },
    "2026-12-18": { busy: [{ from: "19:00", to: "22:00" }] },
  },
};

function loadState() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return JSON.parse(saved);
  } catch {}
  return structuredClone(SEED);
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

/* Datas: sempre strings AAAA-MM-DD, calculadas em UTC. */
const DAY_MS = 86_400_000;
const addDays = (iso, days) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
const fmt = (iso, options) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", ...options }).format(
    new Date(`${iso}T00:00:00Z`),
  );
const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const dayNumber = (iso) => Number(iso.slice(8));
const weekIndex = (iso) => new Date(`${iso}T00:00:00Z`).getUTCDay();
const longDate = (iso) => fmt(iso, { day: "numeric", month: "long" });
const weekdayFull = (iso) => fmt(iso, { weekday: "long" });
const weekdayName = (iso) => weekdayFull(iso).replace("-feira", "");
const monthLong = (iso) => fmt(iso, { month: "long" });
const monthShort = (iso) => fmt(iso, { month: "short" }).replace(".", "");
const yearOf = (iso) => iso.slice(0, 4);
const fullDate = (iso) => `${weekdayName(iso)}, ${longDate(iso)}`;

function shortRange(from, to) {
  if (from === to) return `${dayNumber(from)} ${monthShort(from)}`;
  return from.slice(0, 7) === to.slice(0, 7)
    ? `${dayNumber(from)}–${dayNumber(to)} ${monthShort(to)}`
    : `${dayNumber(from)} ${monthShort(from)} – ${dayNumber(to)} ${monthShort(to)}`;
}

function shiftMonth(ym, delta) {
  const [year, month] = ym.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + delta, 1)).toISOString().slice(0, 7);
}

function escapeHtml(text) {
  return String(text).replace(
    /[&<>"']/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char],
  );
}

/* Horas: minutos desde a meia-noite. */
const toMinutes = (clock) => {
  const [hours, minutes] = clock.split(":").map(Number);
  return hours * 60 + minutes;
};
const toClock = (total) => {
  const wrapped = ((total % 1440) + 1440) % 1440;
  const hours = String(Math.floor(wrapped / 60)).padStart(2, "0");
  return `${hours}:${String(wrapped % 60).padStart(2, "0")}`;
};
function duration(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${rest}` : `${hours} h`;
}

/* Regras da agenda. */
/** Onde estou: a parada do dia ou, entre duas paradas, a última. */
const stopAt = (state, iso) =>
  [...state.stops].reverse().find((stop) => stop.from <= iso) ?? state.stops[0] ?? null;
const firstDay = (state) => state.stops[0]?.from ?? TODAY;
const lastDay = (state) => state.stops[state.stops.length - 1]?.to ?? TODAY;
const isPlanned = (state, iso) => firstDay(state) <= iso && iso <= lastDay(state);
const windowOf = (state) => ({
  from: toMinutes(state.window.from),
  to: toMinutes(state.window.to),
});

/** A janela do dia, cortada em trechos livres e ocupados, em ordem. */
function segmentsOf(state, iso) {
  if (!isPlanned(state, iso)) return [];
  const { from: start, to: end } = windowOf(state);
  const busy = (state.days[iso]?.busy ?? [])
    .map((block) => ({
      from: Math.max(toMinutes(block.from), start),
      to: Math.min(toMinutes(block.to), end),
    }))
    .filter((block) => block.from < block.to)
    .sort((left, right) => left.from - right.from);
  const segments = [];
  let cursor = start;
  for (const block of busy) {
    if (block.from > cursor) segments.push({ state: "free", from: cursor, to: block.from });
    const last = segments[segments.length - 1];
    if (last?.state === "busy" && last.to >= block.from) last.to = Math.max(last.to, block.to);
    else segments.push({ state: "busy", from: block.from, to: block.to });
    cursor = Math.max(cursor, block.to);
  }
  if (cursor < end) segments.push({ state: "free", from: cursor, to: end });
  return segments;
}

/** Tudo o que uma tela precisa para desenhar um dia. */
function dayInfo(state, iso) {
  const stop = stopAt(state, iso);
  const segments = segmentsOf(state, iso);
  const free = segments.filter((segment) => segment.state === "free");
  const busy = segments.filter((segment) => segment.state === "busy");
  const freeMinutes = free.reduce((sum, segment) => sum + segment.to - segment.from, 0);
  const { from, to } = windowOf(state);
  let kind;
  let title;
  if (!segments.length) {
    kind = "none";
    title = "Sem agenda";
  } else if (freeMinutes === to - from) {
    kind = "free";
    title = "Dia livre";
  } else if (!freeMinutes) {
    kind = "busy";
    title = "Dia ocupado";
  } else {
    kind = "partial";
    title = `${duration(freeMinutes)} livres`;
  }
  const offset = daysBetween(TODAY, iso);
  let now = null;
  if (offset === 0 && segments.length) {
    const minute = toMinutes(NOW);
    const current = segments.find((item) => item.from <= minute && minute < item.to);
    now = {
      minute,
      state: current?.state ?? null,
      segment: current ?? null,
      text:
        current?.state === "free"
          ? `Livre até ${toClock(current.to)}`
          : current?.state === "busy"
            ? `Ocupado até ${toClock(current.to)}`
            : "Fora do horário",
    };
  }
  return {
    iso,
    stop,
    segments,
    free,
    busy,
    freeMinutes,
    kind,
    title,
    now,
    tz: stop?.tz ?? VIEWER_TZ,
    relative: { 0: "Hoje", 1: "Amanhã", "-1": "Ontem" }[offset] ?? null,
    place: stop?.city ?? null,
  };
}

/* As duas ações que importam, usadas pelo admin. */

/** Libera a partir de um horário: o bloco que o contém termina ali. */
function freeFrom(state, iso, minute) {
  const blocks = (state.days[iso]?.busy ?? [])
    .map((block) =>
      toMinutes(block.from) < minute && minute < toMinutes(block.to)
        ? { ...block, to: toClock(minute) }
        : block,
    )
    .filter((block) => toMinutes(block.from) !== minute);
  setBlocks(state, iso, blocks);
}

/** Marca como ocupado de um horário a outro, juntando com o que encostar. */
function markBusy(state, iso, from, to) {
  const blocks = [...(state.days[iso]?.busy ?? []), { from: toClock(from), to: toClock(to) }]
    .map((block) => ({ from: toMinutes(block.from), to: toMinutes(block.to) }))
    .sort((left, right) => left.from - right.from);
  const merged = [];
  for (const block of blocks) {
    const last = merged[merged.length - 1];
    if (last && block.from <= last.to) last.to = Math.max(last.to, block.to);
    else merged.push({ ...block });
  }
  setBlocks(state, iso, merged.map((block) => ({ from: toClock(block.from), to: toClock(block.to) })));
}

function setBlocks(state, iso, blocks) {
  if (blocks.length) state.days[iso] = { busy: blocks };
  else delete state.days[iso];
}

/** Quem está com o site aberto vê a mudança sem recarregar. No app, será um refresh periódico. */
function followChanges(state, render) {
  addEventListener("storage", (event) => {
    if (event.key !== STORAGE_KEY) return;
    Object.assign(state, loadState());
    render();
  });
}

/* Calendário: a semana (domingo a sábado) e o mês, como listas de dias. */
function weekDays(iso) {
  const start = addDays(iso, -weekIndex(iso));
  return Array.from({ length: 7 }, (_, index) => addDays(start, index));
}

function monthDays(ym) {
  const first = `${ym}-01`;
  const cells = Array.from({ length: weekIndex(first) }, () => null);
  for (let day = first; day.slice(0, 7) === ym; day = addDays(day, 1)) cells.push(day);
  return cells;
}

const monthTitle = (ym) => capitalize(`${monthLong(`${ym}-01`)} de ${ym.slice(0, 4)}`);
const WEEK_LETTERS = ["D", "S", "T", "Q", "Q", "S", "S"];

/** A forma do dia em miniatura: cada trecho na posição real dentro da janela. */
function glyph(state, iso) {
  const { from, to } = windowOf(state);
  const span = to - from;
  return `<span class="glyph" aria-hidden="true">${segmentsOf(state, iso)
    .map(
      (segment) =>
        `<i class="g-${segment.state}" style="--from:${((segment.from - from) / span) * 100}%;--size:${((segment.to - segment.from) / span) * 100}%"></i>`,
    )
    .join("")}</span>`;
}

function describeDay(state, iso) {
  const info = dayInfo(state, iso);
  return `${capitalize(fullDate(iso))}: ${info.title}`;
}

/* Fuso: todo horário existe na cidade e para quem está vendo a página. */
const VIEWER_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;

function offsetMinutes(timeZone, at) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
    })
      .formatToParts(at)
      .map((part) => [part.type, part.value]),
  );
  const local = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
  return (local - Math.floor(at.getTime() / 60_000) * 60_000) / 60_000;
}

/** Minutos a somar a um horário da cidade para chegar ao horário de quem vê. */
function viewerShift(timeZone, iso) {
  const noon = new Date(`${iso}T12:00:00Z`);
  return offsetMinutes(VIEWER_TZ, noon) - offsetMinutes(timeZone, noon);
}

function zoneDifference(timeZone, iso) {
  const shift = viewerShift(timeZone, iso);
  if (shift === 0) return "mesmo horário que você";
  const hours = Math.abs(shift) / 60;
  const label = Number.isInteger(hours) ? `${hours} h` : `${hours.toFixed(1).replace(".", ",")} h`;
  return `${label} ${shift < 0 ? "à frente de você" : "atrás de você"}`;
}

const viewerClock = (minutes, timeZone, iso) => toClock(minutes + viewerShift(timeZone, iso));
const rangeText = (segment) => `${toClock(segment.from)} – ${toClock(segment.to)}`;
const viewerRange = (segment, timeZone, iso) =>
  `${viewerClock(segment.from, timeZone, iso)} – ${viewerClock(segment.to, timeZone, iso)}`;

/* Navegação entre dias: setas do teclado, gesto de arrastar e link direto (#2026-11-23). */
function createDayNav(state, render) {
  const clamp = (iso) =>
    iso < firstDay(state) ? firstDay(state) : iso > lastDay(state) ? lastDay(state) : iso;
  const fromHash = () => {
    const hash = location.hash.slice(1);
    return /^\d{4}-\d{2}-\d{2}$/.test(hash) ? clamp(hash) : TODAY;
  };
  const nav = {
    day: fromHash(),
    go(iso) {
      const next = clamp(iso);
      if (next === nav.day) return;
      const direction = next > nav.day ? 1 : -1;
      nav.day = next;
      history.replaceState(null, "", `#${next}`);
      render(next, direction);
    },
    step: (delta) => nav.go(addDays(nav.day, delta)),
    today: () => nav.go(TODAY),
    canStep: (delta) => clamp(addDays(nav.day, delta)) !== nav.day,
  };
  addEventListener("keydown", (event) => {
    if (event.target.closest?.("input, textarea, select, dialog")) return;
    if (event.key === "ArrowLeft") nav.step(-1);
    if (event.key === "ArrowRight") nav.step(1);
    if (event.key === "t") nav.today();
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
      if (!start || event.target.closest?.("dialog")) return;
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

/* Faixa do mockup, fora do design: troca de direção. */
function mockBar(current) {
  const items = [
    ["a", "/a", "A Faixas"],
    ["b", "/b", "B App"],
    ["c", "/c", "C Agenda de mesa"],
    ["admin", "/admin", "Admin"],
  ];
  const bar = document.createElement("nav");
  bar.className = "mock-bar";
  bar.setAttribute("aria-label", "Direções do mockup");
  bar.innerHTML = items
    .map(
      ([key, href, label]) =>
        `<a href="${href}" ${key === current ? 'aria-current="page"' : ""}>${label}</a>`,
    )
    .join("");
  document.body.prepend(bar);
  const style = document.createElement("style");
  style.textContent = `
    .mock-bar { position: relative; z-index: 50; display: flex; height: 28px; align-items: center; justify-content: center; gap: 18px; overflow-x: auto; background: #000; color: #8d8d88; font: 500 11px/1 "Geist Mono", ui-monospace, monospace; white-space: nowrap; }
    .mock-bar a { color: inherit; text-decoration: none; }
    .mock-bar a:hover, .mock-bar a[aria-current] { color: #fff; }
  `;
  document.head.append(style);
}
