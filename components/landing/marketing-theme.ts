import { Geist } from "next/font/google";

// Geist is loaded only for the public pages; the app keeps Noto Sans (Tech.md §19.3).
const geist = Geist({ subsets: ["latin"], variable: "--font-geist" });

// Spread on every public-page root, including content that portals out of it (the mobile menu).
// - `data-force-light` keeps it light whatever the visitor's theme (app/globals.css).
// - Pointing --font-sans at Geist makes every font-sans / font-heading utility inside use Geist.
export const marketingScope = {
  "data-force-light": "",
  className: `${geist.variable} font-sans [--font-sans:var(--font-geist)]`,
} as const;
