"use client";

import { createContext, useContext } from "react";
import type { Language } from "../language";

/** The language on screen. Only the public site offers Portuguese; the admin stays in English. */
export const LanguageContext = createContext<Language>("en");

export const useLanguage = () => useContext(LanguageContext);
