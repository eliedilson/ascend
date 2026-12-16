import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { coachReply, libraryReply, type Turn } from "@/lib/ai/coach";
import { getSnapshot } from "@/lib/coach-data";
import { getT } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 120;

const DAILY_LIMIT = 60;
const body = z.object({
  conversationId: z.uuid().nullable(),
  message: z.string().trim().min(1, "Write a message first.").max(2000, "Keep your message under 2,000 characters."),
});

/** One turn with the coach. ASCEND AI answers when it can; otherwise the built-in coach answers from the same data. */
export async function POST(request: NextRequest) {
  const t = await getT();
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: t(parsed.error.issues[0]?.message ?? "That message was not valid.") }, { status: 400 });
  const { message } = parsed.data;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: t("Sign in to continue.") }, { status: 401 });

  let conversationId = parsed.data.conversationId;
  let history: Turn[] = [];
  if (conversationId) {
    const { data: conversation } = await supabase.from("ai_conversations").select("id").eq("id", conversationId).eq("user_id", user.id).maybeSingle();
    if (!conversation) return NextResponse.json({ error: t("That conversation was not found.") }, { status: 404 });
    const { data: previous } = await supabase.from("ai_messages").select("role, content").eq("conversation_id", conversationId).order("created_at", { ascending: false }).limit(16);
    history = ((previous ?? []) as Turn[]).reverse().map((t) => ({ role: t.role, content: t.content.slice(0, 1500) }));
  } else {
    const { data: created, error } = await supabase.from("ai_conversations").insert({ user_id: user.id, title: message.slice(0, 80) }).select("id").single();
    if (error || !created) return NextResponse.json({ error: t("The conversation could not be started. Try again.") }, { status: 500 });
    conversationId = created.id as string;
  }

  const { data: mine, error: saveError } = await supabase
    .from("ai_messages")
    .insert({ conversation_id: conversationId, user_id: user.id, role: "user", content: message, source: "user" })
    .select("id, role, content, source, created_at")
    .single();
  if (saveError || !mine) return NextResponse.json({ error: t("Your message could not be saved. Try again.") }, { status: 500 });

  const snapshot = await getSnapshot();
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const { count } = await supabase.from("ai_requests").select("id", { count: "exact", head: true }).eq("user_id", user.id).gte("created_at", since);

  let reply: string | null = null;
  if ((count ?? 0) < DAILY_LIMIT) {
    await supabase.from("ai_requests").insert({ user_id: user.id, kind: "coach" });
    try {
      reply = await coachReply(snapshot, history, message);
    } catch (error) {
      console.error("[coach/chat] ASCEND AI unavailable, using the built-in coach:", error instanceof Error ? error.message : error);
    }
  }
  const fallback = reply === null;
  reply ??= libraryReply(snapshot, message, t);

  const { data: answer, error: answerError } = await supabase
    .from("ai_messages")
    .insert({ conversation_id: conversationId, user_id: user.id, role: "assistant", content: reply, source: fallback ? "library" : "ai" })
    .select("id, role, content, source, created_at")
    .single();
  if (answerError || !answer) return NextResponse.json({ error: t("The reply could not be saved. Try again.") }, { status: 500 });
  await supabase.from("ai_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId);

  return NextResponse.json({ conversationId, messages: [mine, answer], fallback });
}
