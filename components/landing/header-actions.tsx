import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { getHomePath, getSession } from "@/lib/dal";
import { en } from "@/lib/strings/en";
import { cn } from "@/lib/utils";

const t = en.landing.actions;

// Signed out: Log in + Get started, both to the sign-in page (PRD LAND-3).
// "Log in" is hidden on the smallest screens to keep the header on one line.
export function GuestActions() {
  return (
    <>
      <Link href="/login" className={cn(buttonVariants({ variant: "ghost" }), "hidden sm:inline-flex")}>
        {t.login}
      </Link>
      <Link href="/login" className={cn(buttonVariants())}>
        {t.getStarted}
      </Link>
    </>
  );
}

// Signed in: one button to the user's home page (PRD LAND-4). Reads the session, so it
// renders inside the header's Suspense boundary.
export async function HeaderActions() {
  const session = await getSession();
  if (!session) return <GuestActions />;
  const home = await getHomePath(session);
  return (
    <Link href={home} className={cn(buttonVariants())}>
      {t.goToDashboard}
    </Link>
  );
}
