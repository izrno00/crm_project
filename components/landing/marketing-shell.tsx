import { cn } from "@/lib/utils";
import { marketingScope } from "@/components/landing/marketing-theme";
import { SiteFooter } from "@/components/landing/site-footer";
import { SiteHeader } from "@/components/landing/site-header";

// The frame of every public page (/, /privacy, /terms): Geist, always light, header and footer.
export function MarketingShell({ children }: { children: React.ReactNode }) {
  return (
    <div
      data-force-light={marketingScope["data-force-light"]}
      className={cn(marketingScope.className, "flex min-h-svh flex-col bg-background text-foreground")}
    >
      <SiteHeader />
      <main className="flex-1">{children}</main>
      <SiteFooter />
    </div>
  );
}

// The page container shared by every public section (docs/ui-rules.md).
export function Container({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("mx-auto w-full max-w-6xl px-4 sm:px-6", className)}>{children}</div>;
}
