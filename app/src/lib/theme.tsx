"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Theme = "night" | "ivory";

const ThemeContext = createContext<{ theme: Theme; toggle: () => void }>({ theme: "night", toggle: () => {} });

/** Runs before paint (see layout.tsx) so a saved ivory theme does not flash night first. */
export const THEME_BOOT = `try{var t=localStorage.getItem("gordion.theme");if(t==="ivory")document.documentElement.classList.add("theme-ivory")}catch(e){}`;

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>("night");
  useEffect(() => {
    if (document.documentElement.classList.contains("theme-ivory")) {
      setTheme("ivory");
      // The browser chrome follows the saved theme too, not only the toggle.
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#ece4d5");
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
