"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Theme = "night" | "ivory";

const ThemeContext = createContext<{ theme: Theme; toggle: () => void }>({ theme: "ivory", toggle: () => {} });

/** Runs before paint (see layout.tsx). Ivory is the default; a visitor who chose night keeps night, with no flash. */
export const THEME_BOOT = `try{var t=localStorage.getItem("gordion.theme");if(t!=="night")document.documentElement.classList.add("theme-ivory")}catch(e){document.documentElement.classList.add("theme-ivory")}`;

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>("ivory");
  useEffect(() => {
    if (!document.documentElement.classList.contains("theme-ivory")) {
      setTheme("night");
      // The browser chrome follows the saved theme too, not only the toggle.
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#0a0908");
    }
  }, []);
  const toggle = () => {
    const next: Theme = theme === "night" ? "ivory" : "night";
    setTheme(next);
    document.documentElement.classList.toggle("theme-ivory", next === "ivory");
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", next === "ivory" ? "#ece4d5" : "#0a0908");
    try {
      window.localStorage.setItem("gordion.theme", next);
    } catch {
      // storage unavailable: the theme still applies for this visit
    }
  };
  return <ThemeContext.Provider value={{ theme, toggle }}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
