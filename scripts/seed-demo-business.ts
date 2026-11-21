// Creates the DEV-only demo business "Sparkle Home Cleaning" and its owner, Laura Bennett,
// used for the landing page screenshots (PRD §5.14, DB.md §11, Tech.md §19.4).
//
//   npm run seed:demo
//
// Then run supabase/seed-demo.sql for the inquiries and conversations.
//
// Idempotent: anything that already exists is skipped (an existing password is never changed).
// Needs SUPABASE_SECRET_KEY in .env.local. Optional env var:
//   SEED_DEV_PASSWORD   password for the owner if it is created (otherwise one is generated and printed)
//
// The .example domain is reserved, so the owner and business addresses can never receive mail.
// This script builds its own client with the secret key: utils/supabase/admin.ts
// imports "server-only", which throws outside Next.js.

import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../lib/database.types";

const DEV_PROJECT_REF = "zbpimhaqjuabdzjruxjd";

const OWNER_EMAIL = "laura@sparklehomecleaning.example";
const OWNER_NAME = "Laura Bennett";
const BUSINESS_NAME = "Sparkle Home Cleaning";
const BUSINESS_SLUG = "sparkle-home-cleaning";
const BUSINESS_EMAIL = "hello@sparklehomecleaning.example";
const BUSINESS_WEBSITE = "https://sparklehomecleaning.example";
const TIMEZONE = "Europe/London";
const TEST_SITE_ORIGIN = "http://localhost:5500";
// create_business_with_owner names its first source "Main website"; the demo calls it "Website".
const RPC_SOURCE_NAME = "Main website";
const SOURCE_NAMES = ["Website", "Booking form"];

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secretKey = process.env.SUPABASE_SECRET_KEY;

if (!url || !secretKey) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY in .env.local.");
  process.exit(1);
}
if (!url.includes(DEV_PROJECT_REF)) {
  console.error(`Refusing to seed: ${url} is not the dev project (${DEV_PROJECT_REF}). Never seed prod.`);
  process.exit(1);
}

const supabase = createClient<Database>(url, secretKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// 14+ characters, always contains letters and digits (the app's password rule).
const newPassword = () => process.env.SEED_DEV_PASSWORD || `${randomBytes(9).toString("base64url")}a1`;

async function findUserId(email: string): Promise<string | null> {
  const { data, error } = await supabase.auth.admin.listUsers({ page: 1, perPage: 200 });
  if (error) throw error;
  return data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase())?.id ?? null;
}

async function ensureUser(email: string, fullName: string) {
  const existing = await findUserId(email);
  if (existing) {
    console.log(`  = ${email} already exists`);
    return existing;
  }
  const password = newPassword();
  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (error || !data.user) throw error ?? new Error(`Could not create ${email}`);
  console.log(`  + ${email}  password: ${password}`);
  return data.user.id;
}

async function ensureBusiness(ownerId: string): Promise<string> {
  const { data: membership, error } = await supabase
    .from("memberships")
    .select("business_id")
    .eq("user_id", ownerId)
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (membership) {
    console.log(`  = business already linked`);
    return membership.business_id;
  }

  const { data: existing, error: slugError } = await supabase
    .from("businesses")
    .select("id")
    .eq("slug", BUSINESS_SLUG)
    .maybeSingle();
  if (slugError) throw slugError;
  if (existing) {
    throw new Error(`A business with slug "${BUSINESS_SLUG}" exists but ${OWNER_EMAIL} is not its member.`);
  }

  const { data: businessId, error: rpcError } = await supabase.rpc("create_business_with_owner", {
    p_owner_id: ownerId,
    p_name: BUSINESS_NAME,
    p_slug: BUSINESS_SLUG,
    p_email: BUSINESS_EMAIL,
    p_website: BUSINESS_WEBSITE,
    p_timezone: TIMEZONE,
    p_sender_name: BUSINESS_NAME,
    // Placeholder until a sending domain exists (Tech.md §8).
    p_sender_email: `${BUSINESS_SLUG}@mail.flowdesk.invalid`,
    p_allowed_origins: [TEST_SITE_ORIGIN],
  });
  if (rpcError) throw rpcError;
  console.log(`  + business "${BUSINESS_NAME}"`);
  return businessId;
}

async function ensureSources(businessId: string) {
  const { data: sources, error } = await supabase
    .from("inquiry_sources")
    .select("id, name")
    .eq("business_id", businessId);
  if (error) throw error;

  const rpcSource = sources.find((s) => s.name === RPC_SOURCE_NAME);
  const hasWebsite = sources.some((s) => s.name === SOURCE_NAMES[0]);
  if (rpcSource && !hasWebsite) {
    const { error: renameError } = await supabase
      .from("inquiry_sources")
      .update({ name: SOURCE_NAMES[0] })
      .eq("id", rpcSource.id);
    if (renameError) throw renameError;
    console.log(`  + source "${RPC_SOURCE_NAME}" renamed to "${SOURCE_NAMES[0]}"`);
    sources.push({ id: rpcSource.id, name: SOURCE_NAMES[0] });
  }

  for (const name of SOURCE_NAMES) {
    if (sources.some((s) => s.name === name)) {
      console.log(`  = source "${name}" exists`);
      continue;
    }
    const { error: insertError } = await supabase
      .from("inquiry_sources")
      .insert({ business_id: businessId, name, allowed_origins: [TEST_SITE_ORIGIN] });
    if (insertError) throw insertError;
    console.log(`  + source "${name}"`);
  }
}

async function main() {
  console.log("Demo owner");
  const ownerId = await ensureUser(OWNER_EMAIL, OWNER_NAME);
  console.log("Demo business");
  const businessId = await ensureBusiness(ownerId);
  await ensureSources(businessId);
  console.log("Done. Next: run supabase/seed-demo.sql.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
