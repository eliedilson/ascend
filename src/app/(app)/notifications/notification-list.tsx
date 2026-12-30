"use client";

import { Award, BadgeCheck, Bell, Hourglass, Megaphone, Lightbulb, CalendarClock, FileText, Flame, Handshake, Receipt, ShieldCheck, Sunrise, Users, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/card";
import { Notice } from "@/components/ui/field";
import type { AnyNotificationType, Notification } from "@/lib/coach";
import { useT } from "@/lib/i18n/client";
import { translateNotification } from "@/lib/i18n/notifications";
import type { T } from "@/lib/i18n/translate";
import type { ProofMedia, ReviewDetail } from "@/lib/squad-data";
import { ProofGallery, ReviewButtons, ReviewDone } from "@/components/review-card";
import { deleteNotification, markNotificationsRead } from "./actions";

const ICONS: Record<AnyNotificationType, LucideIcon> = {
  deadline: CalendarClock,
  streak_risk: Flame,
  verification_request: ShieldCheck,
  verification_result: ShieldCheck,
  partner: Handshake,
  ai_suggestion: Lightbulb,
  squad_activity: Users,
  report_ready: FileText,
  achievement: Award,
  announcement: Megaphone,
  first_week: Sunrise,
  premium_receipt: Receipt,
  premium_approved: BadgeCheck,
  premium_rejected: Receipt,
  premium_voided: Receipt,
  premium_changed: BadgeCheck,
  premium_ending: Hourglass,
  premium_ended: Hourglass,
};

function when(iso: string, t: T): string {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 1) return t("just now");
  if (minutes < 60) return t("{n} min ago", { n: minutes });
  if (minutes < 1440) return t("{n} h ago", { n: Math.round(minutes / 60) });
  const days = Math.round(minutes / 1440);
  return days === 1 ? t("yesterday") : t("{n} days ago", { n: days });
}

export function NotificationList({ notifications, reviews = [], media = {} }: { notifications: Notification[]; reviews?: ReviewDetail[]; media?: ProofMedia }) {
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const unread = notifications.filter((n) => !n.read_at).length;
  // A request that still waits for this person is answered right here, with the proof in view.
  const waiting = new Map(reviews.map((r) => [`/squad/review/${r.id}`, r]));
  const shownReview = new Set<string>();

  const run = (action: () => Promise<{ ok: true } | { ok: false; error: string }>) =>
    start(async () => {
      setError(null);
      const result = await action();
      if (!result.ok) setError(result.error);
    });

  if (!notifications.length) {
    return <EmptyState title={t("Nothing yet")} body={t("Deadline reminders, verification requests, squad activity and your reports will show up here.")} />;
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
          {unread ? t("{n} unread", { n: unread }) : t("All caught up")}
        </p>
        {unread ? (
          <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(() => markNotificationsRead(null))}>
            {t("Mark all as read")}
          </Button>
        ) : null}
      </div>
      <ul className="space-y-2">
        {notifications.map((n) => {
          const Icon = ICONS[n.type] ?? Bell;
          const shown = translateNotification(t, n.title, n.body);
          const review = n.type === "verification_request" && n.link && !shownReview.has(n.link) ? waiting.get(n.link) : undefined;
          if (review && n.link) shownReview.add(n.link);
          const content = (
            <>
              <p className="flex items-center gap-2 text-sm font-medium text-ink">
                {!n.read_at ? <span className="h-2 w-2 shrink-0 rounded-full bg-primary" aria-label={t("Unread")} /> : null}
                <span className="min-w-0 break-words">{shown.title}</span>
              </p>
              {shown.body ? <p className="mt-0.5 break-words text-sm text-ink-muted">{shown.body}</p> : null}
              <p className="mt-1 text-xs text-ink-faint" suppressHydrationWarning>{when(n.created_at, t)}</p>
            </>
          );
          return (
            <li key={n.id} className={`flex items-start gap-3 rounded-[10px] border px-4 py-3 ${n.read_at ? "border-line bg-surface" : "border-line-strong bg-surface-2"}`}>
              <Icon size={18} className="mt-0.5 shrink-0 text-ink-muted" aria-hidden />
              {review ? (
                <div className="min-w-0 flex-1" data-notification-review={review.id}>
                  <Link href={n.link!} className="block">
                    {content}
                  </Link>
                  <div className="mt-3 space-y-3">
                    <ProofGallery proofs={review.proofs} media={media} />
                    <ReviewButtons review={review} />
                  </div>
                </div>
              ) : n.type === "verification_request" && n.link ? (
                <div className="min-w-0 flex-1">
                  <Link href={n.link} className="block" onClick={() => (!n.read_at ? run(() => markNotificationsRead([n.id])) : undefined)}>
                    {content}
                  </Link>
                  <div className="mt-2 empty:hidden">
                    <ReviewDone id={n.link.split("/").pop() ?? ""} />
                  </div>
                </div>
              ) : n.link ? (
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
                aria-label={t("Remove notification: {title}", { title: shown.title })}
                className="-mr-1 grid h-8 w-8 shrink-0 place-items-center rounded-[8px] text-ink-faint hover:bg-surface-3 hover:text-ink"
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
