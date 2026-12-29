import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const body = z.object({ id: z.uuid() });

/**
 * Confirms a squad mate's challenge from the notification on a phone. It is the same answer
 * as the Confirm button in the app, given by the signed-in person and checked by the same
 * database rule: a squad mate, not the owner, once, with the proof still in place.
 */
export async function POST(request: NextRequest) {
  // Only this site's own pages and service worker may ask.
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.headers.get("host")) return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Not valid." }, { status: 400 });

  const { data, error } = await supabase.rpc("review_peer_verification", { p_user_challenge_id: parsed.data.id, p_approve: true, p_note: "" });
  // Already answered, withdrawn, or no longer a squad mate: the notification is out of date.
  if (error) return NextResponse.json({ error: "No longer waiting." }, { status: 409 });
  revalidatePath("/", "layout");
  return NextResponse.json({ status: (data as { status?: string } | null)?.status ?? "approved" });
}
