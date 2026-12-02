"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Lang = "tr" | "en";

const LangContext = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({ lang: "tr", setLang: () => {} });

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("tr");
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("gordion.lang");
      if (saved === "tr" || saved === "en") setLangState(saved);
    } catch {
      // storage unavailable: keep Turkish
    }
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const setLang = (l: Lang) => {
    setLangState(l);
    try {
      window.localStorage.setItem("gordion.lang", l);
    } catch {
      // ignore
    }
  };
  return <LangContext.Provider value={{ lang, setLang }}>{children}</LangContext.Provider>;
}

export function useLang() {
  return useContext(LangContext);
}

/** Picks the string for the current language: t({ tr: "…", en: "…" }). */
export function useT() {
  const { lang } = useLang();
  return <T,>(s: { tr: T; en: T }) => s[lang];
}
