import { Geist, Geist_Mono } from "next/font/google";

// Geist is loaded only for the public pages; the app keeps Noto Sans (Tech.md §19.3).
const geist = Geist({ subsets: ["latin"], variable: "--font-geist" });
// Geist Mono only sets the small numbered labels in the value section, below the fold: no preload.
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono", preload: false });

// Spread on every public-page root, including content that portals out of it (the mobile menu).
// - `data-force-light` keeps it light whatever the visitor's theme (app/globals.css).
// - Pointing --font-sans at Geist makes every font-sans / font-heading utility inside use Geist,
//   and --font-mono at Geist Mono does the same for font-mono.
export const marketingScope = {
  "data-force-light": "",
  className: `${geist.variable} ${geistMono.variable} font-sans [--font-sans:var(--font-geist)] [--font-mono:var(--font-geist-mono)]`,
} as const;
