"use client";

import { MessagesSquare, Plus, SendHorizontal, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useCoachSidebarSlot } from "@/components/coach-sidebar-slot";
import { Button, buttonClass } from "@/components/ui/button";
import { Notice, Textarea } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";
import { STARTER_QUESTIONS, type CoachMessage, type Conversation } from "@/lib/coach";
import { deleteConversation } from "./actions";

export function Chat({ conversationId, conversations, initial }: { conversationId: string | null; conversations: Conversation[]; initial: CoachMessage[] }) {
  const router = useRouter();
  const t = useT();
  const sidebarSlot = useCoachSidebarSlot();
  const [id, setId] = useState(conversationId);
  const [messages, setMessages] = useState(initial);
  const [list, setList] = useState(conversations);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const end = useRef<HTMLDivElement>(null);
  const sequence = useRef(0);
  const usedBuiltIn = messages.some((m) => m.source === "library");

  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest", behavior: messages.length > initial.length ? "smooth" : "auto" });
  }, [messages, sending, initial.length]);

  async function send(text: string) {
    const message = text.trim();
    if (!message || sending) return;
    setError(null);
    setSending(true);
    setDraft("");
    const optimistic: CoachMessage = { id: `pending-${(sequence.current += 1)}`, role: "user", content: message, source: "user", created_at: "" };
    setMessages((list) => [...list, optimistic]);
    try {
      const response = await fetch("/api/coach/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conversationId: id, message }) });
      const data = (await response.json().catch(() => null)) as { conversationId?: string; messages?: CoachMessage[]; error?: string } | null;
      if (!response.ok || !data?.messages || !data.conversationId) {
        setMessages((list) => list.filter((m) => m.id !== optimistic.id));
        setDraft(message);
        setError(data?.error ?? t("Your message could not be sent. Try again."));
        return;
      }
      setMessages((list) => [...list.filter((m) => m.id !== optimistic.id), ...data.messages!]);
      if (!id) {
        // Keep this component mounted: update the address and the list in place.
        setId(data.conversationId);
        setList((all) => [{ id: data.conversationId!, title: message.slice(0, 80), updated_at: new Date().toISOString() }, ...all]);
        window.history.replaceState(null, "", `/coach?c=${data.conversationId}`);
      }
    } catch {
      setMessages((list) => list.filter((m) => m.id !== optimistic.id));
      setDraft(message);
      setError(t("Your message could not be sent. Check your connection and try again."));
    } finally {
      setSending(false);
    }
  }

  const newButton = (
    <Link href="/coach" className={buttonClass("secondary", "sm", "w-full shrink-0")}>
      <Plus size={15} aria-hidden /> {t("New conversation")}
    </Link>
  );
  // One copy only is ever in the page: in the app sidebar on wide screens, below the chat otherwise.
  const conversationList = (listClass: string) => (
    <>
      {newButton}
        {list.length ? (
          <ul className={listClass} aria-label={t("Earlier conversations")}>
            {list.map((c) => (
              <li key={c.id} className="group flex items-center gap-1">
                <Link
                  href={`/coach?c=${c.id}`}
                  aria-current={c.id === id ? "page" : undefined}
                  className={cn("min-w-0 flex-1 truncate rounded-[10px] px-3 py-2 text-sm transition-colors", c.id === id ? "bg-surface-2 text-ink" : "text-ink-muted hover:bg-surface-2/60 hover:text-ink")}
                >
                  {c.title}
                </Link>
                <button
                  type="button"
                  disabled={pending}
                  aria-label={t("Delete conversation: {title}", { title: c.title })}
                  onClick={() =>
                    start(async () => {
                      const result = await deleteConversation(c.id);
                      if (!result.ok) return setError(result.error);
                      setList((all) => all.filter((x) => x.id !== c.id));
                      if (c.id === id) router.push("/coach");
                    })
                  }
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-[8px] text-ink-faint hover:bg-surface-3 hover:text-ink"
                >
                  <Trash2 size={14} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
    </>
  );

  return (
    <div className="flex flex-col gap-4">
      {sidebarSlot ? (
        createPortal(
          <div className="mt-4 flex min-h-0 flex-1 flex-col border-t border-line pt-4">
            <p className="mb-2 px-3 text-xs font-medium text-ink-faint">{t("Conversations")}</p>
            {conversationList("-mr-2 mt-3 min-h-0 flex-1 space-y-1 overflow-y-auto pr-2")}
          </div>,
          sidebarSlot,
        )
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
              <div key={m.id} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
                <div
                  data-role={m.role}
                  className={cn(
                    "max-w-[88%] whitespace-pre-wrap break-words rounded-[14px] px-4 py-3 text-sm leading-relaxed sm:max-w-[80%]",
                    m.role === "user" ? "bg-primary-fill text-white" : "border border-line bg-surface-2 text-ink",
                  )}
                >
                  <span className="sr-only">{m.role === "user" ? t("You: ") : "ASCEND AI: "}</span>
                  {m.content}
                </div>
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
          {usedBuiltIn ? (
            <div className="mb-3">
              <Notice tone="info">{t("ASCEND AI is unavailable right now, so the built-in coach is answering from your data. It covers focus, progress, money, obstacles, big goals and books.")}</Notice>
            </div>
          ) : null}
          {error ? (
            <div className="mb-3">
              <Notice>{error}</Notice>
            </div>
          ) : null}
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              send(draft);
            }}
          >
            <label htmlFor="coach-message" className="sr-only">
              {t("Message ASCEND AI")}
            </label>
            <Textarea
              id="coach-message"
              rows={1}
              maxLength={2000}
              placeholder={t("Ask your coach…")}
              className="max-h-40 min-h-11! flex-1 py-2.5"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send(draft);
                }
              }}
            />
            <Button type="submit" disabled={sending || !draft.trim()} aria-label={t("Send message")} className="w-11 px-0">
              <SendHorizontal size={17} aria-hidden />
            </Button>
          </form>
          <p className="mt-2 text-xs text-ink-faint">{t("ASCEND AI is a coach, not a doctor, lawyer or financial adviser. For those, see a professional.")}</p>
        </div>
      </section>
    </div>
  );
}
