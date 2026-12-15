"use client";

import { Award, Bell, Megaphone, Bot, CalendarClock, FileText, Flame, Handshake, ShieldCheck, Users, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/card";
import { Notice } from "@/components/ui/field";
import type { Notification, NotificationType } from "@/lib/coach";
import { deleteNotification, markNotificationsRead } from "./actions";

const ICONS: Record<NotificationType, LucideIcon> = {
  deadline: CalendarClock,
  streak_risk: Flame,
  verification_request: ShieldCheck,
  verification_result: ShieldCheck,
  partner: Handshake,
  ai_suggestion: Bot,
  squad_activity: Users,
  report_ready: FileText,
  achievement: Award,
  announcement: Megaphone,
};

function when(iso: string): string {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.round(minutes / 60)} h ago`;
  const days = Math.round(minutes / 1440);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

export function NotificationList({ notifications }: { notifications: Notification[] }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const unread = notifications.filter((n) => !n.read_at).length;

  const run = (action: () => Promise<{ ok: true } | { ok: false; error: string }>) =>
    start(async () => {
      setError(null);
      const result = await action();
      if (!result.ok) setError(result.error);
    });

  if (!notifications.length) {
    return <EmptyState title="Nothing yet" body="Deadline reminders, verification requests, squad activity and your reports will show up here." />;
  }

  return (
    <div>
      {error ? (
        <div className="mb-4">
          <Notice>{error}</Notice>
        </div>
      ) : null}
      <div className="mb-3 flex items-center justify-between">
        <p className="text-sm text-ink-muted" role="status">
          {unread ? `${unread} unread` : "All caught up"}
        </p>
        {unread ? (
          <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(() => markNotificationsRead(null))}>
            Mark all as read
          </Button>
        ) : null}
      </div>
      <ul className="space-y-2">
        {notifications.map((n) => {
          const Icon = ICONS[n.type] ?? Bell;
          const content = (
            <>
              <p className="flex items-center gap-2 text-sm font-medium text-ink">
                {!n.read_at ? <span className="h-2 w-2 shrink-0 rounded-full bg-primary" aria-label="Unread" /> : null}
                <span className="min-w-0 break-words">{n.title}</span>
              </p>
              {n.body ? <p className="mt-0.5 break-words text-sm text-ink-muted">{n.body}</p> : null}
              <p className="mt-1 text-xs text-ink-faint">{when(n.created_at)}</p>
            </>
          );
          return (
            <li key={n.id} className={`flex items-start gap-3 rounded-[12px] border px-4 py-3 ${n.read_at ? "border-line bg-surface" : "border-primary/30 bg-primary-soft"}`}>
              <Icon size={18} className="mt-0.5 shrink-0 text-ink-muted" aria-hidden />
              {n.link ? (
                <Link href={n.link} className="min-w-0 flex-1" onClick={() => (!n.read_at ? run(() => markNotificationsRead([n.id])) : undefined)}>
                  {content}
                </Link>
              ) : (
                <div className="min-w-0 flex-1">{content}</div>
              )}
              <button
                type="button"
                disabled={pending}
                onClick={() => run(() => deleteNotification(n.id))}
                aria-label={`Remove notification: ${n.title}`}
                className="-mr-1 grid h-8 w-8 shrink-0 place-items-center rounded-lg text-ink-faint hover:bg-surface-3 hover:text-ink"
              >
                <X size={15} aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
