/*
 * Base do mockup: dados de exemplo, regras e a parte da tela que o site e o
 * admin dividem. O produto é só livre ou ocupado, com horários, e o que importa
 * é poder corrigir o dia em dois toques quando algo acaba antes ou atrasa.
 *
 * Não existe lugar nem fuso aqui. No app, os blocos ficam guardados como
 * instantes, e cada pessoa vê os horários no fuso do próprio aparelho.
 */

/* O mockup fica parado neste instante, para a história fazer sentido. */
const TODAY = "2026-11-20";
const NOW = "10:40";
const STORAGE_KEY = "schedule-mockup-v5";
const FIRST_DAY = "2026-11-01";
const LAST_DAY = "2027-01-31";

/** Tipos opcionais de um horário ocupado: coisas que podem atrasar. */
const BLOCK_TYPES = {
  flight: { label: "Voo", doing: "Em voo" },
  airport: { label: "Aeroporto", doing: "No aeroporto" },
  transit: { label: "Deslocamento", doing: "Em deslocamento" },
};

const SEED = {
  updatedAt: "09:12",
  window: { from: "08:00", to: "22:00" },
  days: {
    "2026-11-19": { busy: [{ from: "09:00", to: "11:00" }, { from: "16:00", to: "17:30" }] },
    "2026-11-20": {
      busy: [
        { from: "10:00", to: "12:00" },
        { from: "14:00", to: "15:30" },
        { from: "16:00", to: "18:00", type: "airport" },
        { from: "18:00", to: "20:30", type: "flight" },
      ],
    },
    "2026-11-21": { busy: [{ from: "08:00", to: "09:30", type: "transit" }] },
    "2026-11-23": { busy: [{ from: "13:00", to: "18:00" }] },
    "2026-11-24": { busy: [{ from: "08:00", to: "22:00" }] },
    "2026-11-25": { busy: [{ from: "09:00", to: "12:00" }] },
    "2026-11-27": { busy: [{ from: "07:30", to: "13:00", type: "flight" }] },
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

/** Quem está com o site aberto vê a mudança sem recarregar. No app, será um refresh periódico. */
function followChanges(state, render) {
  addEventListener("storage", (event) => {
    if (event.key !== STORAGE_KEY) return;
    for (const key of Object.keys(state)) delete state[key];
    Object.assign(state, loadState());
    render();
  });
}

/* Datas: strings AAAA-MM-DD, calculadas em UTC. */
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
const weekdayName = (iso) => fmt(iso, { weekday: "long" }).replace("-feira", "");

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
  const hours = String(Math.floor(total / 60)).padStart(2, "0");
  return `${hours}:${String(total % 60).padStart(2, "0")}`;
};
function duration(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${rest}` : `${hours} h`;
}
const rangeText = (segment) => `${toClock(segment.from)} – ${toClock(segment.to)}`;

/* Regras da agenda. */
const windowOf = (state) => ({
  from: toMinutes(state.window.from),
  to: toMinutes(state.window.to),
});

/** O dia cortado em trechos livres e ocupados, em ordem. */
function segmentsOf(state, iso) {
  const { from: start, to: end } = windowOf(state);
  const blocks = (state.days[iso]?.busy ?? [])
    .map((block, index) => ({
      index,
      type: block.type ?? null,
      from: Math.max(toMinutes(block.from), start),
      to: Math.min(toMinutes(block.to), end),
    }))
    .filter((block) => block.from < block.to)
    .sort((left, right) => left.from - right.from);
  const segments = [];
  let cursor = start;
  for (const block of blocks) {
    const from = Math.max(block.from, cursor);
    if (from >= block.to) continue;
    if (from > cursor) segments.push({ state: "free", from: cursor, to: from });
    segments.push({ state: "busy", from, to: block.to, type: block.type, index: block.index });
    cursor = block.to;
  }
  if (cursor < end) segments.push({ state: "free", from: cursor, to: end });
  return segments;
}

/** Tudo o que a tela precisa para desenhar um dia. */
function dayInfo(state, iso) {
  const segments = segmentsOf(state, iso);
  const freeMinutes = segments
    .filter((segment) => segment.state === "free")
    .reduce((sum, segment) => sum + segment.to - segment.from, 0);
  const { from, to } = windowOf(state);
  const title =
    freeMinutes === to - from
      ? "Dia livre"
      : freeMinutes
        ? `${duration(freeMinutes)} livres`
        : "Dia ocupado";
  const offset = daysBetween(TODAY, iso);
  let now = null;
  if (offset === 0) {
    const minute = toMinutes(NOW);
    const segment = segments.find((item) => item.from <= minute && minute < item.to) ?? null;
    const type = BLOCK_TYPES[segment?.type];
    now = {
      minute,
      segment,
      state: segment?.state ?? null,
      text: !segment
        ? "Fora do horário"
        : segment.state === "free"
          ? `Livre até ${toClock(segment.to)}`
          : `${type?.doing ?? "Ocupado"} até ${toClock(segment.to)}`,
      mayShift: Boolean(type),
    };
  }
  return {
    iso,
    segments,
    title,
    now,
    relative: { 0: "Hoje", 1: "Amanhã", "-1": "Ontem" }[offset] ?? null,
  };
}

/* Correções, usadas pelo admin. */
function setBlocks(state, iso, blocks) {
  if (blocks.length) state.days[iso] = { busy: blocks };
  else delete state.days[iso];
}

/** Livre a partir de um horário: o bloco que o contém termina ali. */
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

/** Um horário ocupado novo, juntando com o que encostar e for do mesmo tipo. */
function addBusy(state, iso, from, to, type = null) {
  const blocks = [...(state.days[iso]?.busy ?? []), { from: toClock(from), to: toClock(to), type }]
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
      from: toClock(block.from),
      to: toClock(block.to),
      ...(block.type ? { type: block.type } : {}),
    })),
  );
}

/* A parte da tela que o site e o admin dividem. */
function dateLabel(iso) {
  const info = daysBetween(TODAY, iso);
  const lead = { 0: "Hoje, ", 1: "Amanhã, ", "-1": "Ontem, " }[info] ?? "";
  const text = `${lead}${weekdayName(iso)}, ${longDate(iso)}`;
  return lead ? text : capitalize(text);
}

function rowsHtml(info, { interactive = false } = {}) {
  return info.segments
    .map((segment) => {
      const what = segment.state === "free" ? "Livre" : BLOCK_TYPES[segment.type]?.label ?? "Ocupado";
      const minute = info.now?.minute;
      const past = minute !== undefined && segment.to <= minute;
      const current = minute !== undefined && segment.from <= minute && minute < segment.to;
      const classes = `row ${segment.state} ${past ? "past" : ""} ${current ? "current" : ""}`;
      const inner = `<span>${rangeText(segment)}</span><span>${what}</span>`;
      return interactive
        ? `<li><button type="button" class="${classes}" data-from="${segment.from}" data-to="${segment.to}" ${segment.state === "busy" ? `data-index="${segment.index}"` : ""}>${inner}</button></li>`
        : `<li class="${classes}">${inner}</li>`;
    })
    .join("");
}

function calendarHtml(state, ym, selected) {
  const first = `${ym}-01`;
  const cells = Array.from({ length: weekIndex(first) }, () => "<span></span>");
  for (let day = first; day.slice(0, 7) === ym; day = addDays(day, 1)) {
    const inRange = FIRST_DAY <= day && day <= LAST_DAY;
    const busy = state.days[day]?.busy?.length;
    cells.push(
      `<button type="button" data-day="${day}" ${inRange ? "" : "disabled"} class="${day === TODAY ? "today" : ""} ${busy ? "has-busy" : ""}" ${day === selected ? 'aria-current="date"' : ""}>${dayNumber(day)}</button>`,
    );
  }
  return `
    <div class="cal-head">
      <span>${capitalize(fmt(first, { month: "long", year: "numeric" }))}</span>
      <span>
        <button type="button" data-month="-1" aria-label="Mês anterior">‹</button>
        <button type="button" data-month="1" aria-label="Próximo mês">›</button>
      </span>
    </div>
    <div class="cal-grid">${["D", "S", "T", "Q", "Q", "S", "S"].map((letter) => `<i>${letter}</i>`).join("")}${cells.join("")}</div>`;
}

/* Navegação entre dias: setas do teclado, gesto de arrastar e link direto (#2026-11-23). */
function createDayNav(render) {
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
  addEventListener("keydown", (event) => {
    if (event.target.closest?.("input, textarea, select, dialog")) return;
    if (event.key === "ArrowLeft") nav.step(-1);
    if (event.key === "ArrowRight") nav.step(1);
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
