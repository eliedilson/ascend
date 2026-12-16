"use client";

import { Flag, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Avatar } from "@/components/avatar";
import { Button } from "@/components/ui/button";
import { Input, Notice } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";
import type { ChatMessage, MemberProfile } from "@/lib/squad-data";
import { createClient } from "@/lib/supabase/client";
import { deleteMessage, report, sendMessage } from "./actions";

type Props = { squadId: string; initial: ChatMessage[]; profiles: Record<string, MemberProfile>; blocked: string[]; me: string; isAdmin: boolean };

const POLL_MS = 6000;

export function Chat({ squadId, initial, profiles, blocked, me, isAdmin }: Props) {
  const t = useT();
  const [messages, setMessages] = useState(initial);
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const [reporting, setReporting] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const list = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  const merge = useCallback((incoming: ChatMessage[]) => {
    setMessages((current) => {
      const known = new Set(current.map((m) => m.id));
      const fresh = incoming.filter((m) => !known.has(m.id));
      return fresh.length ? [...current, ...fresh].sort((a, b) => a.created_at.localeCompare(b.created_at)) : current;
    });
  }, []);

  // Live updates over Supabase Realtime, with a light poll as a safety net so the
  // chat still moves if the live connection is unavailable.
  useEffect(() => {
    const supabase = createClient();
    const sync = async () => {
      const { data } = await supabase.from("messages").select("id, author_id, body, created_at").eq("squad_id", squadId).order("created_at", { ascending: false }).limit(100);
      if (!data) return;
      const latest = (data as ChatMessage[]).reverse();
      setMessages((current) => {
        const ids = new Set(latest.map((m) => m.id));
        const oldest = latest[0]?.created_at ?? "";
        // Keep what is older than the window; within it, the server is the source of truth (covers deletions).
        const kept = current.filter((m) => m.created_at < oldest && !ids.has(m.id));
        const next = [...kept, ...latest];
        return next.length === current.length && next.every((m, i) => m.id === current[i].id) ? current : next;
      });
    };
    const channel = supabase
      .channel(`squad-chat-${squadId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `squad_id=eq.${squadId}` }, (payload) => merge([payload.new as ChatMessage]))
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "messages" }, (payload) => setMessages((current) => current.filter((m) => m.id !== (payload.old as { id?: string }).id)))
      .subscribe((status) => setLive(status === "SUBSCRIBED"));
    const timer = setInterval(sync, POLL_MS);
    return () => {
      clearInterval(timer);
      supabase.removeChannel(channel);
    };
  }, [squadId, merge]);

  useEffect(() => {
    if (stick.current && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [messages]);

  const shown = messages.filter((m) => !m.author_id || !blocked.includes(m.author_id));

  return (
    <div className="flex h-[calc(100dvh-19rem)] min-h-[22rem] max-w-2xl flex-col rounded-[14px] border border-line bg-surface">
      <div
        ref={list}
        role="log"
        aria-label={t("Squad chat")}
        aria-live="polite"
        className="flex-1 space-y-3 overflow-y-auto p-4"
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
      >
        {shown.length ? (
          shown.map((m) => {
            const author = m.author_id ? profiles[m.author_id] : null;
            const name = author ? author.display_name || author.username : t("Former member");
            const mine = m.author_id === me;
            return (
              <div key={m.id} className={cn("group flex items-end gap-2", mine && "flex-row-reverse")}>
                {mine ? null : <Avatar url={author?.avatar_url ?? null} name={name} size={28} frame={author?.frame} />}
                <div className={cn("min-w-0 max-w-[80%] rounded-[14px] px-3.5 py-2", mine ? "bg-primary text-white" : "bg-surface-2 text-ink")}>
                  {mine ? null : <p className="text-xs font-medium text-ink-muted">{name}</p>}
                  <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">{m.body}</p>
                  <p className={cn("mt-0.5 text-[11px]", mine ? "text-white/70" : "text-ink-faint")}>
                    {new Date(m.created_at).toLocaleTimeString(t.intl, { hour: "numeric", minute: "2-digit" })}
                  </p>
                </div>
                {!mine && m.author_id ? (
                  <button
                    type="button"
                    aria-label={t("Report this message")}
                    aria-expanded={reporting === m.id}
                    onClick={() => {
                      setReason("");
                      setNotice(null);
                      setReporting((v) => (v === m.id ? null : m.id));
                    }}
                    className={cn("grid size-8 shrink-0 place-items-center rounded-[8px] text-ink-faint hover:text-ink focus-visible:opacity-100 group-hover:opacity-100", reporting === m.id ? "opacity-100" : "opacity-0 max-lg:opacity-60")}
                  >
                    <Flag size={13} aria-hidden />
                  </button>
                ) : null}
                {mine || isAdmin ? (
                  <button
                    type="button"
                    aria-label={t("Delete this message")}
                    onClick={() =>
                      start(async () => {
                        const result = await deleteMessage(m.id);
                        if (!result.ok) return setError(result.error);
                        setMessages((current) => current.filter((x) => x.id !== m.id));
                      })
                    }
                    className="grid size-8 shrink-0 place-items-center rounded-[8px] text-ink-faint opacity-0 hover:text-danger focus-visible:opacity-100 group-hover:opacity-100"
                  >
                    <Trash2 size={13} aria-hidden />
                  </button>
                ) : null}
              </div>
            );
          })
        ) : (
          <p className="py-10 text-center text-sm text-ink-faint">{t("No messages yet. Start the conversation.")}</p>
        )}
      </div>

      {reporting ? (
        <form
          className="flex flex-wrap gap-2 border-t border-line px-3 py-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            start(async () => {
              const result = await report({ target_type: "message", target_id: reporting, reason });
              if (!result.ok) return setError(result.error);
              setReporting(null);
              setReason("");
              setNotice(t("Reported to your squad admins."));
            });
          }}
        >
          <label htmlFor="report-message" className="sr-only">
            {t("What is wrong with this message?")}
          </label>
          <Input id="report-message" className="h-9 min-w-0 flex-1" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("What is wrong with this message?")} autoFocus />
          <Button type="submit" size="sm" variant="secondary" disabled={pending}>
            {t("Send report")}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setReporting(null)}>
            {t("Cancel")}
          </Button>
        </form>
      ) : null}
      {notice ? (
        <div className="px-4 pb-2">
          <Notice tone="success">{notice}</Notice>
        </div>
      ) : null}
      {error ? (
        <div className="px-4 pb-2">
          <Notice>{error}</Notice>
        </div>
      ) : null}
      <form
        className="flex gap-2 border-t border-line p-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!body.trim()) return;
          setError(null);
          const text = body;
          setBody("");
          stick.current = true;
          start(async () => {
            const result = await sendMessage(text);
            if (!result.ok) {
              setBody(text);
              return setError(result.error);
            }
            merge([result.message]);
          });
        }}
      >
        <label htmlFor="chat-message" className="sr-only">
          {t("Message your squad")}
        </label>
        <Input id="chat-message" className="min-w-0 flex-1" maxLength={2000} autoComplete="off" value={body} onChange={(e) => setBody(e.target.value)} placeholder={t("Message your squad…")} />
        <Button type="submit" disabled={pending || !body.trim()}>
          {t("Send")}
        </Button>
      </form>
      <p className="sr-only" role="status">
        {live ? t("Live updates connected") : t("Checking for new messages every few seconds")}
      </p>
    </div>
  );
}
