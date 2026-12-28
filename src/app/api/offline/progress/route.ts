import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { logSchema } from "@/lib/challenge-schema";
import { createClient } from "@/lib/supabase/server";

const entry = z.object({ client_id: z.uuid(), user_challenge_id: z.uuid(), amount: logSchema.shape.amount, logged_on: logSchema.shape.logged_on });
const body = z.object({ entries: z.array(z.unknown()).min(1).max(100) });

/**
 * Takes the progress a phone logged while it had no connection. Each entry is saved as the
 * person, under the same rules as logging by hand; one that was already saved is not saved
 * again. The answer says, entry by entry, what happened, so the phone can stop holding it.
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Not valid." }, { status: 400 });

  const results: { client_id: string | null; status: "saved" | "duplicate" | "refused" }[] = [];
  const today = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  for (const raw of parsed.data.entries) {
    const e = entry.safeParse(raw);
    if (!e.success) {
      const id = z.object({ client_id: z.uuid() }).safeParse(raw);
      results.push({ client_id: id.success ? id.data.client_id : null, status: "refused" });
      continue;
    }
    // A phone's clock can be ahead; an entry dated in the future is filed under today.
    const { error } = await supabase.from("progress_logs").insert({
      user_challenge_id: e.data.user_challenge_id,
      user_id: auth.user.id,
      amount: e.data.amount,
      logged_on: e.data.logged_on > today ? today : e.data.logged_on,
      client_id: e.data.client_id,
    });
    // 23505: this entry arrived before. A missing column, or no leave to write it: the offline database file has not been run.
    // A refusal by the row rules is different: the challenge is no longer running, and the entry is let go.
    if (!error) results.push({ client_id: e.data.client_id, status: "saved" });
    else if (error.code === "23505") results.push({ client_id: e.data.client_id, status: "duplicate" });
    else if (error.code === "42703" || error.code === "PGRST204" || (error.code === "42501" && !/row-level security/i.test(error.message))) return NextResponse.json({ error: "Offline progress is not ready on this server yet." }, { status: 503 });
    else results.push({ client_id: e.data.client_id, status: "refused" });
  }
  if (results.some((r) => r.status === "saved")) revalidatePath("/", "layout");
  return NextResponse.json({ results });
}
