import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { LangProvider } from "@/lib/i18n";
import { THEME_BOOT, ThemeProvider } from "@/lib/theme";
import { SiteFooter, SiteHeader } from "@/components/Chrome";
import { Stars } from "@/components/Stars";

export const metadata: Metadata = {
  title: "Gordion: borç düğümünü tek işlemde çöz",
  description:
    "Tedarik zincirindeki onaylı faturaları en az nakitle mahsup eden, eksik halkayı Pim Kasası ile tamamlayan Avalanche protokolü.",
};

export const viewport: Viewport = {
  themeColor: "#0a0908",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="tr" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body>
        <ThemeProvider>
          <LangProvider>
            <Stars />
            <SiteHeader />
            <main id="main" tabIndex={-1}>
              {children}
            </main>
            <SiteFooter />
          </LangProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
