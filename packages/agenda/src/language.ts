/**
 * The site speaks English, or Portuguese when the viewer picks it. The choice is
 * never taken from the device or its region: English is the default.
 */
export type Language = "en" | "pt";

export const LANGUAGES: Language[] = ["en", "pt"];

export const isLanguage = (value: unknown): value is Language =>
  value === "en" || value === "pt";

export const LOCALES: Record<Language, string> = { en: "en-US", pt: "pt-BR" };

/** Short names, written by hand: Intl adds dots and commas in Portuguese. */
export const PT_WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
export const PT_MONTHS = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
];

/** Lowercase, without accents: "Amanhã" reads as "amanha". */
export const plain = (text: string) =>
  text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
