import { after } from "next/server";
import { isAuthorizedCronRequest } from "@/lib/ai/cron-auth";
import { runDueAiJobs } from "@/lib/ai/runner";

// AI runner trigger (Tech.md §18.4, DB.md §7.5). Supabase cron POSTs here once a minute; in dev,
// `npm run ai:run` does. There is no user session: the bearer secret is the authorisation, and
// the request body is ignored. The route answers at once and does the work after the response,
// so pg_net's 5-second timeout is never the limit.
//
//   POST /api/cron/ai-jobs   Authorization: Bearer {CRON_SECRET}

// Runs on the Node.js runtime, the default (a `runtime` export is not allowed with Cache
// Components). Enough for a run: the runner stops claiming after about 4 minutes (lib/ai/runner.ts).
export const maxDuration = 300;

const status = (code: number) => new Response(null, { status: code });

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error("[ai-runner] CRON_SECRET is not set");
    return status(500);
  }
  if (!isAuthorizedCronRequest(request.headers.get("authorization"), secret)) return status(401);

  after(() => runDueAiJobs());
  return status(202);
}
