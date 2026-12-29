import type { Metadata } from "next";
import { Archivo, Instrument_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { ThemeSync } from "@/components/theme-sync";
import { APP_NAME, APP_DESCRIPTION } from "@/lib/config";

// UI face (design spec: Switzer — Instrument Sans is its closest Google twin).
const uiSans = Instrument_Sans({
  variable: "--font-inter", // keeps the existing CSS var wiring
  subsets: ["latin"],
});

// Display face (design spec): Archivo, heavy weights, uppercase + tight tracking.
const display = Archivo({
  variable: "--font-grotesk",
  subsets: ["latin"],
  weight: ["500", "600", "700", "800", "900"],
});

// Console micro-labels (Film Studio design).
const mono = JetBrains_Mono({
  variable: "--font-jbmono",
  subsets: ["latin"],
  weight: ["500", "600"],
});

export const metadata: Metadata = {
  title: `${APP_NAME} — Create, in a few words`,
  description: APP_DESCRIPTION,
};

// LIGHT is the only theme now (dark setting removed). Force it before paint so
// a stale saved 'dark' preference from an older build can't flash through.
const themeScript = `
try { document.documentElement.setAttribute('data-theme', 'light'); localStorage.setItem('theme','light'); } catch (e) {}
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html data-glass-app="platform"
      lang="en"
      data-theme="light"
      suppressHydrationWarning
      className={`${uiSans.variable} ${display.variable} ${mono.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-dvh">
        <ThemeSync />
        {children}
      </body>
    </html>
  );
}
