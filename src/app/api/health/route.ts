import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * For uptime monitors. Says whether the app is up and can reach its database, and nothing else:
 * no versions, settings or counts.
 */
export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  let database = false;
  if (url && key) {
    // The list of levels is the one thing signed-out visitors may read.
    const response = await fetch(`${url}/rest/v1/levels?select=level&limit=1`, { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: "no-store", signal: AbortSignal.timeout(5000) }).catch(() => null);
    database = Boolean(response?.ok);
  }
  return NextResponse.json({ ok: database, app: true, database }, { status: database ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
