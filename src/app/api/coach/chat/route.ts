import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { coachReply, libraryReply, type CoachAttachments, type Turn } from "@/lib/ai/coach";
import { attachmentInfo, MAX_ATTACHMENT_TEXT, MAX_ATTACHMENTS, MAX_IMAGE_BASE64 } from "@/lib/coach";
import { getSnapshot } from "@/lib/coach-data";
import { getT } from "@/lib/i18n/server";
import { getPremium } from "@/lib/premium";
import { FREE_COACH_DAILY, isFree, PREMIUM_COACH_DAILY } from "@/lib/premium-limits";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 120;

const name = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .transform((v) => v.replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, 120));
const attachment = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("image"), name, mediaType: z.enum(["image/jpeg", "image/png", "image/webp"]), data: z.string().min(100).max(MAX_IMAGE_BASE64).regex(/^[A-Za-z0-9+/]+={0,2}$/) }),
  z.object({ kind: z.literal("text"), name, text: z.string().trim().min(1).max(MAX_ATTACHMENT_TEXT + 500) }),
]);
const body = z
  .object({
    conversationId: z.uuid().nullable(),
    message: z.string().trim().max(2000, "Keep your message under 2,000 characters."),
    attachments: z.array(attachment).max(MAX_ATTACHMENTS, "Attach up to four files to one message.").optional(),
  })
  .refine((v) => v.message.length > 0 || (v.attachments?.length ?? 0) > 0, "Write a message first.");

type Stored = { kind: "image"; name: string } | { kind: "text"; name: string; text: string };
type Previous = { role: Turn["role"]; content: string; attachments?: unknown };

/** An earlier turn as the coach reads it again: the words, and the text of the documents that came with it. */
function turnOf(row: Previous, withDocuments: boolean): Turn {
  let content = row.content.slice(0, 1500);
  for (const a of Array.isArray(row.attachments) ? (row.attachments as Stored[]) : []) {
    if (a?.kind === "text" && typeof a.text === "string") content += withDocuments ? `\n[I attached the document "${a.name}":\n${a.text.slice(0, 8000)}\n— end of "${a.name}"]` : `\n[I attached the document "${a.name}" earlier.]`;
    else if (a?.kind === "image") content += `\n[I attached a picture, "${a.name}". It is no longer available to you; rely on what you said about it then.]`;
  }
  return { role: row.role, content };
}

/** One turn with the coach. ASCEND AI answers when it can; otherwise the built-in coach answers from the same data. */
export async function POST(request: NextRequest) {
  const t = await getT();
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: t(!parsed.error.issues[0]?.message || parsed.error.issues[0].message === "That value is not valid." ? "That message was not valid." : parsed.error.issues[0].message) }, { status: 400 });
  const sent = parsed.data.attachments ?? [];
  const message = parsed.data.message || t("Here is what I attached.");
  const attachments: CoachAttachments = {
    documents: sent.flatMap((a) => (a.kind === "text" ? [{ name: a.name, text: a.text.slice(0, MAX_ATTACHMENT_TEXT) }] : [])),
    images: sent.flatMap((a) => (a.kind === "image" ? [{ name: a.name, mediaType: a.mediaType, data: a.data }] : [])),
  };
  // Kept with the message: names, and the text of documents. Never a picture.
  const stored: Stored[] = sent.map((a) => (a.kind === "text" ? { kind: "text", name: a.name, text: a.text.slice(0, MAX_ATTACHMENT_TEXT) } : { kind: "image", name: a.name }));

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: t("Sign in to continue.") }, { status: 401 });

  // Where subscriptions are on, attachments are part of premium, and the daily allowance is smaller without it.
  // Decided here, on the server, whatever the page showed.
  const free = isFree(await getPremium());
  if (free && sent.length) return NextResponse.json({ error: t("Attachments are part of premium. Your message was not sent."), premium: true }, { status: 403 });
  const dailyLimit = free ? FREE_COACH_DAILY : PREMIUM_COACH_DAILY;

  let conversationId = parsed.data.conversationId;
  let history: Turn[] = [];
  if (conversationId) {
    const { data: conversation } = await supabase.from("ai_conversations").select("id").eq("id", conversationId).eq("user_id", user.id).maybeSingle();
    if (!conversation) return NextResponse.json({ error: t("That conversation was not found.") }, { status: 404 });
    const earlier = (columns: string) => supabase.from("ai_messages").select(columns).eq("conversation_id", conversationId).order("created_at", { ascending: false }).limit(16);
    let { data: previous } = await earlier("role, content, attachments");
    if (!previous) ({ data: previous } = await earlier("role, content"));
    const rows = ((previous ?? []) as unknown as Previous[]).reverse();
    // The text of earlier documents is read again only for the latest message that had any.
    const lastWithDocuments = rows.findLastIndex((r) => Array.isArray(r.attachments) && (r.attachments as Stored[]).some((a) => a?.kind === "text"));
    history = rows.map((row, i) => turnOf(row, i === lastWithDocuments));
  } else {
    const { data: created, error } = await supabase.from("ai_conversations").insert({ user_id: user.id, title: (parsed.data.message || sent[0]?.name || message).slice(0, 80) }).select("id").single();
    if (error || !created) return NextResponse.json({ error: t("The conversation could not be started. Try again.") }, { status: 500 });
    conversationId = created.id as string;
  }

  const save = (withAttachments: boolean) =>
    supabase
      .from("ai_messages")
      .insert({ conversation_id: conversationId, user_id: user.id, role: "user", content: message, source: "user", ...(withAttachments ? { attachments: stored } : {}) })
      .select("id, role, content, source, created_at")
      .single();
  let { data: mine, error: saveError } = await save(stored.length > 0);
  // Before the attachments database file is run the column is missing: the message is still saved, without them.
  if (saveError && stored.length) ({ data: mine, error: saveError } = await save(false));
  if (saveError || !mine) return NextResponse.json({ error: t("Your message could not be saved. Try again.") }, { status: 500 });

  const snapshot = await getSnapshot();
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const { count } = await supabase.from("ai_requests").select("id", { count: "exact", head: true }).eq("user_id", user.id).gte("created_at", since);

  let reply: string | null = null;
  const withinAllowance = (count ?? 0) < dailyLimit;
  if (withinAllowance) {
    await supabase.from("ai_requests").insert({ user_id: user.id, kind: "coach" });
    try {
      reply = await coachReply(snapshot, history, message, attachments);
    } catch (error) {
      console.error("[coach/chat] ASCEND AI unavailable, using the built-in coach:", error instanceof Error ? error.message : error);
    }
  }
  const fallback = reply === null;
  // The built-in coach reads the person's ASCEND data only: say so when something was attached.
  reply ??= (stored.length ? `${t("I cannot open attachments right now, so this answer comes from your ASCEND data only.")}\n\n` : "") + libraryReply(snapshot, message, t);

  const { data: answer, error: answerError } = await supabase
    .from("ai_messages")
    .insert({ conversation_id: conversationId, user_id: user.id, role: "assistant", content: reply.slice(0, 8000), source: fallback ? "library" : "ai" })
    .select("id, role, content, source, created_at")
    .single();
  if (answerError || !answer) return NextResponse.json({ error: t("The reply could not be saved. Try again.") }, { status: 500 });
  await supabase.from("ai_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId);

  // A free member who has used the day's allowance is told so once, by the page, with a link to premium.
  return NextResponse.json({ conversationId, messages: [{ ...mine, attachments: attachmentInfo(stored) }, answer], fallback, ...(free && !withinAllowance ? { allowanceUsed: FREE_COACH_DAILY } : {}) });
}
