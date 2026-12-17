"use client";

import { FileText, Image as ImageIcon, MessagesSquare } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useCoachSidebarSlot } from "@/components/coach-sidebar-slot";
import { premiumLink } from "@/components/premium/premium-note";
import { Notice } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";
import { STARTER_QUESTIONS, type CoachMessage, type Conversation } from "@/lib/coach";
import { PREMIUM_COACH_DAILY } from "@/lib/premium-limits";
import { deleteConversation } from "./actions";
import type { PendingAttachment } from "@/lib/coach-attachments";
import { AnswerTools, Composer } from "./composer";
import { ConversationList, SIDEBAR_LIST_CLASS, SidebarConversations } from "./conversations";

export function Chat({ conversationId, conversations, initial, locked = false }: { conversationId: string | null; conversations: Conversation[]; initial: CoachMessage[]; /** Subscriptions are on and this person has no premium. */ locked?: boolean }) {
  const router = useRouter();
  const t = useT();
  const sidebarSlot = useCoachSidebarSlot();
  const [id, setId] = useState(conversationId);
  const idRef = useRef(conversationId);
  const busy = useRef(false);
  const [messages, setMessages] = useState(initial);
  const [list, setList] = useState(conversations);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Set when the server says a free member has used the day's messages with ASCEND AI.
  const [allowanceUsed, setAllowanceUsed] = useState<number | null>(null);
  const [pending, start] = useTransition();
  const end = useRef<HTMLDivElement>(null);
  const sequence = useRef(0);
  const usedBuiltIn = messages.some((m) => m.source === "library");

  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest", behavior: messages.length > initial.length ? "smooth" : "auto" });
  }, [messages, sending, initial.length]);

  /** Sends one message. Gives back the coach's answer, or null when it was not sent. */
  const send = useCallback(
    async (text: string, attached: PendingAttachment[] = []): Promise<string | null> => {
      const message = text.trim();
      if ((!message && !attached.length) || busy.current) return null;
      busy.current = true;
      setError(null);
      setSending(true);
      setDraft("");
      const shown = attached.map((a) => ({ kind: a.kind, name: a.name }));
      const optimistic: CoachMessage = { id: `pending-${(sequence.current += 1)}`, role: "user", content: message || t("Here is what I attached."), source: "user", created_at: "", attachments: shown.length ? shown : null };
      setMessages((list) => [...list, optimistic]);
      const undo = (why: string) => {
        setMessages((list) => list.filter((m) => m.id !== optimistic.id));
        setDraft(message);
        setError(why);
        return null;
      };
      try {
        const attachments = attached.map((a) => (a.kind === "image" ? { kind: a.kind, name: a.name, mediaType: a.mediaType, data: a.data } : { kind: a.kind, name: a.name, text: a.text }));
        const response = await fetch("/api/coach/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conversationId: idRef.current, message, ...(attachments.length ? { attachments } : {}) }) });
        const data = (await response.json().catch(() => null)) as { conversationId?: string; messages?: CoachMessage[]; error?: string; allowanceUsed?: number } | null;
        if (!response.ok || !data?.messages || !data.conversationId) return undo(data?.error ?? (response.status === 413 ? t("Those attachments are too large to send together. Remove one and try again.") : t("Your message could not be sent. Try again.")));
        setMessages((list) => [...list.filter((m) => m.id !== optimistic.id), ...data.messages!]);
        setAllowanceUsed(typeof data.allowanceUsed === "number" ? data.allowanceUsed : null);
        if (!idRef.current) {
          // Keep this component mounted: update the address and the list in place.
          idRef.current = data.conversationId;
          setId(data.conversationId);
          setList((all) => [{ id: data.conversationId!, title: (message || shown[0]?.name || "").slice(0, 80), updated_at: new Date().toISOString() }, ...all]);
          window.history.replaceState(null, "", `/coach?c=${data.conversationId}`);
        }
        return data.messages.find((m) => m.role === "assistant")?.content ?? "";
      } catch {
        return undo(t("Your message could not be sent. Check your connection and try again."));
      } finally {
        busy.current = false;
        setSending(false);
      }
    },
    [t],
  );

  const remove = (cid: string) =>
    start(async () => {
      const result = await deleteConversation(cid);
      if (!result.ok) return setError(result.error);
      setList((all) => all.filter((x) => x.id !== cid));
      if (cid === id) router.push("/coach");
    });
  // One copy only is ever in the page: in the app sidebar on wide screens, below the chat otherwise.
  const conversationList = (listClass: string) => <ConversationList list={list} currentId={id} busy={pending} onDelete={remove} listClass={listClass} />;

  return (
    <div className="flex flex-col gap-4">
      {sidebarSlot ? (
        createPortal(<SidebarConversations>{conversationList(SIDEBAR_LIST_CLASS)}</SidebarConversations>, sidebarSlot)
      ) : (
        <aside className="order-2 lg:hidden">{conversationList("mt-3 space-y-1")}</aside>
      )}

      <section aria-label={t("Conversation with ASCEND AI")} className="order-1 flex min-h-[26rem] w-full min-w-0 flex-col rounded-[14px] border border-line bg-surface">
        <div className="flex-1 space-y-4 p-4 sm:p-6" aria-live="polite">
          {!messages.length ? (
            <div className="mx-auto max-w-md py-6 text-center">
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-full border border-line bg-surface-2 text-ink-muted">
                <MessagesSquare size={22} aria-hidden />
              </span>
              <h2 className="mt-4 text-lg font-semibold tracking-tight text-ink">{t("Ask me anything about your climb")}</h2>
              <p className="mt-1 text-sm text-ink-muted">{t("I answer from your real data: your challenges, scores, streak and dreams.")}</p>
              <ul className="mt-5 space-y-2">
                {STARTER_QUESTIONS.map((q) => (
                  <li key={q}>
                    <button
                      type="button"
                      disabled={sending}
                      onClick={() => send(t(q))}
                      className="w-full rounded-[10px] border border-transparent bg-surface-2/60 px-3.5 py-2.5 text-left text-sm text-ink transition-colors hover:border-line-strong hover:bg-surface-2"
                    >
                      {t(q)}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            messages.map((m) => (
              <div key={m.id} className={cn("flex flex-col", m.role === "user" ? "items-end" : "items-start")}>
                <div
                  data-role={m.role}
                  className={cn(
                    "max-w-[88%] whitespace-pre-wrap break-words rounded-[14px] px-4 py-3 text-sm leading-relaxed sm:max-w-[80%]",
                    m.role === "user" ? "bg-primary-fill text-white" : "border border-line bg-surface-2 text-ink",
                  )}
                >
                  <span className="sr-only">{m.role === "user" ? t("You: ") : "ASCEND AI: "}</span>
                  {m.content}
                  {m.attachments?.length ? (
                    <ul className="mt-2 flex flex-wrap gap-1.5" aria-label={t("Attached to this message")} data-message-attachments="">
                      {m.attachments.map((a, i) => (
                        <li key={i} className="flex max-w-full items-center gap-1.5 rounded-[8px] bg-white/15 px-2 py-1 text-xs">
                          {a.kind === "image" ? <ImageIcon size={13} aria-hidden /> : <FileText size={13} aria-hidden />}
                          <span className="max-w-[12rem] truncate">{a.name}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
                {m.role === "user" ? null : <AnswerTools text={m.content} />}
              </div>
            ))
          )}
          {sending ? (
            <div className="flex justify-start" role="status">
              <div className="flex items-center gap-1.5 rounded-[14px] border border-line bg-surface-2 px-4 py-3.5">
                <span className="sr-only">{t("ASCEND AI is thinking")}</span>
                {[0, 1, 2].map((i) => (
                  <span key={i} className="orbit-pulse h-1.5 w-1.5 rounded-full bg-ink-muted" style={{ animationDelay: `${i * 0.2}s` }} />
                ))}
              </div>
            </div>
          ) : null}
          <div ref={end} />
        </div>

        <div className="border-t border-line p-3 sm:p-4">
          {allowanceUsed !== null ? (
            <div className="mb-3" data-premium-note-lock="allowance">
              <Notice tone="info">
                {t.rich("You have used today’s {n} messages with ASCEND AI, so the built-in coach is answering from your data. <a>Premium</a> raises the daily allowance to {m}.", { a: premiumLink }, { n: allowanceUsed, m: PREMIUM_COACH_DAILY })}
              </Notice>
            </div>
          ) : usedBuiltIn ? (
            <div className="mb-3">
              <Notice tone="info">{t("ASCEND AI is unavailable right now, so the built-in coach is answering from your data. It covers focus, progress, money, obstacles, big goals and books.")}</Notice>
            </div>
          ) : null}
          {error ? (
            <div className="mb-3">
              <Notice>{error}</Notice>
            </div>
          ) : null}
          <Composer value={draft} onChange={setDraft} onSend={send} sending={sending} maxLength={2000} locked={locked} />
          <p className="mt-2 text-xs text-ink-faint">{t("ASCEND AI is a coach, not a doctor, lawyer or financial adviser. For those, see a professional.")}</p>
        </div>
      </section>
    </div>
  );
}
