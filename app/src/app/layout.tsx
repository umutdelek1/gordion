import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { LangProvider } from "@/lib/i18n";
import { THEME_BOOT, ThemeProvider } from "@/lib/theme";
import { SiteFooter, SiteHeader } from "@/components/Chrome";

export const metadata: Metadata = {
  title: "Gordion: borç düğümünü tek işlemde çöz",
  description:
    "Tedarik zincirindeki onaylı faturaları tek işlemde mahsup eden, döngüleri nakitsiz kapatıp eksik halkayı Pim Kasası ile tamamlayan Avalanche protokolü.",
};

export const viewport: Viewport = {
  themeColor: "#ece4d5",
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
