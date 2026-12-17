"use client";

import { Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useCoachSidebarSlot } from "@/components/coach-sidebar-slot";
import { buttonClass } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";
import type { Conversation } from "@/lib/coach";
import { deleteConversation } from "./actions";

/** The "New conversation" button and the earlier conversations, each with its delete button. */
export function ConversationList({ list, currentId, busy, onDelete, listClass }: { list: Conversation[]; currentId: string | null; busy: boolean; onDelete: (id: string) => void; listClass: string }) {
  const t = useT();
  return (
    <>
      <Link href="/coach" className={buttonClass("secondary", "sm", "w-full shrink-0")}>
        <Plus size={15} aria-hidden /> {t("New conversation")}
      </Link>
      {list.length ? (
        <ul className={listClass} aria-label={t("Earlier conversations")}>
          {list.map((c) => (
            <li key={c.id} className="group flex items-center gap-1">
              <Link
                href={`/coach?c=${c.id}`}
                aria-current={c.id === currentId ? "page" : undefined}
                className={cn("min-w-0 flex-1 truncate rounded-[10px] px-3 py-2 text-sm transition-colors", c.id === currentId ? "bg-surface-2 text-ink" : "text-ink-muted hover:bg-surface-2/60 hover:text-ink")}
              >
                {c.title}
              </Link>
              <button type="button" disabled={busy} aria-label={t("Delete conversation: {title}", { title: c.title })} onClick={() => onDelete(c.id)} className="grid h-8 w-8 shrink-0 place-items-center rounded-[8px] text-ink-faint hover:bg-surface-3 hover:text-ink">
                <Trash2 size={14} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

/** The frame the list sits in when it is shown in the app sidebar. */
export function SidebarConversations({ children }: { children: React.ReactNode }) {
  const t = useT();
  return (
    <div className="mt-4 flex min-h-0 flex-1 flex-col border-t border-line pt-4">
      <p className="mb-2 px-3 text-xs font-medium text-ink-faint">{t("Conversations")}</p>
      {children}
    </div>
  );
}

export const SIDEBAR_LIST_CLASS = "-mr-2 mt-3 min-h-0 flex-1 space-y-1 overflow-y-auto pr-2";

/**
 * The conversations in the app sidebar on the Reports and Patterns tabs (wide screens only):
 * the same list as beside the chat, so a conversation is one click away from any tab.
 */
export function TabConversations({ conversations }: { conversations: Conversation[] }) {
  const slot = useCoachSidebarSlot();
  const [list, setList] = useState(conversations);
  const [pending, start] = useTransition();
  if (!slot) return null;
  const remove = (id: string) =>
    start(async () => {
      const result = await deleteConversation(id);
      if (result.ok) setList((all) => all.filter((x) => x.id !== id));
    });
  return createPortal(
    <SidebarConversations>
      <ConversationList list={list} currentId={null} busy={pending} onDelete={remove} listClass={SIDEBAR_LIST_CLASS} />
    </SidebarConversations>,
    slot,
  );
}
