import { NextResponse } from "next/server";
import type { Provider } from "@/lib/integrations/providers";
import { syncProvider, type SyncOutcome } from "@/lib/integrations/sync";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Refreshes the signed-in person's own connections. At most once a minute per connection. */
export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Importing is not set up on this server yet." }, { status: 503 });

  // Read with the person's own session, so a suspended account gets nothing.
  const { data, error } = await supabase.from("integrations").select("provider, last_synced_at").eq("status", "connected");
  if (error) return NextResponse.json({ error: "Your connections could not be read." }, { status: 403 });
  const outcomes: SyncOutcome[] = [];
  for (const row of (data ?? []) as { provider: Provider; last_synced_at: string | null }[]) {
    if (row.last_synced_at && Date.now() - new Date(row.last_synced_at).getTime() < 60_000) {
      outcomes.push({ provider: row.provider, status: "synced", logged: 0 });
      continue;
    }
    outcomes.push(await syncProvider(admin, user.id, row.provider));
  }
  return NextResponse.json({ ok: true, outcomes });
}
