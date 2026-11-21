import type { Metadata } from "next";
import { Noto_Sans } from "next/font/google";
import { ThemeProvider } from "next-themes";
import "./globals.css";
import { cn } from "@/lib/utils";
import { Toaster } from "@/components/ui/sonner";

// Noto Sans is the only typeface: body, headings (`font-heading`) and numbers (`font-mono`)
// all resolve to it in globals.css.
const notoSans = Noto_Sans({subsets:['latin'],variable:'--font-sans'});

export const metadata: Metadata = {
  title: {
    default: "Flowdesk",
    template: "%s · Flowdesk",
  },
  description: "Flowdesk: one inbox for every website inquiry.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn("h-full", "antialiased", "font-sans", notoSans.variable)}
    >
      {/* Browser extensions often add attributes to <body> before React loads
          (e.g. location="localhost"), which triggers a harmless hydration warning. */}
      <body suppressHydrationWarning className="min-h-full flex flex-col">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
          {children}
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
