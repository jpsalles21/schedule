/** Small helpers for the command line's completion. */

/** Day words the prompt offers after commands that take a day, months included. */
export const DAY_WORDS = [
  "today",
  "tomorrow",
  "yesterday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

/** The same, in Portuguese and without accents, as the prompt reads them. */
export const DAY_WORDS_PT = [
  "hoje",
  "amanha",
  "ontem",
  "segunda",
  "terca",
  "quarta",
  "quinta",
  "sexta",
  "sabado",
  "domingo",
  "janeiro",
  "fevereiro",
  "marco",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

/** The start that all the words share. */
export function commonPrefix(words: string[]): string {
  const [first = "", ...rest] = words;
  let size = first.length;
  for (const word of rest) {
    let index = 0;
    while (index < size && word[index] === first[index]) index += 1;
    size = index;
  }
  return first.slice(0, size);
}

function distance(left: string, right: string): number {
  const row = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    let previous = row[0] ?? 0;
    row[0] = i;
    for (let j = 1; j <= right.length; j += 1) {
      const kept = row[j] ?? 0;
      const swap = previous + (left[i - 1] === right[j - 1] ? 0 : 1);
      row[j] = Math.min(kept + 1, (row[j - 1] ?? 0) + 1, swap);
      previous = kept;
    }
  }
  return row[right.length] ?? 0;
}

/** The name a typo most likely meant, if one is close enough. */
export function closest(word: string, names: string[]): string | null {
  let best: string | null = null;
  let score = Math.min(2, Math.floor(word.length / 2));
  for (const name of names) {
    const next = distance(word, name);
    if (next <= score && (best === null || next < score)) {
      best = name;
      score = next;
    }
  }
  return best;
}
