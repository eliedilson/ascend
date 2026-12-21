import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Avatar } from "@/components/avatar";
import { Card, CardHeader } from "@/components/ui/card";
import { ACTION_LABELS, getCommunityState, getReminderState, getUser, shortDate } from "@/lib/admin-data";
import { emailConfigured } from "@/lib/email";
import { OnboardingReminderOne } from "../onboarding-reminders";
import { CommunityControl } from "./community-control";
import { UserControls } from "./user-controls";

export default async function AdminUserPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [u, community, reminder] = await Promise.all([getUser(id), getCommunityState(id), getReminderState(id)]);
  if (!u) notFound();
  const name = u.display_name || u.username;
  const c = (k: string) => u.challenges[k] ?? 0;

  return (
    <div className="space-y-6">
      <Link href="/admin/users" className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink">
        <ArrowLeft size={15} aria-hidden /> All users
      </Link>

      <div className="flex flex-wrap items-center gap-4">
        <Avatar url={u.avatar_url} name={name} size={56} frame={u.frame} />
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight text-ink">
            {name}
            {u.is_admin ? <span className="rounded-[8px] bg-primary-soft px-2 py-0.5 text-xs font-medium text-primary">Admin</span> : null}
            {u.suspended_at ? <span className="rounded-[8px] bg-danger-soft px-2 py-0.5 text-xs font-medium text-danger">Suspended</span> : null}
          </h1>
          <p className="mt-1 break-all text-sm text-ink-muted">
            @{u.username} · {u.email ?? "no email"}
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Account" />
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            {[
              ["Joined", shortDate(u.created_at)],
              ["Last active", shortDate(u.last_active)],
              ["Onboarding", u.onboarded ? "Finished" : "Not finished"],
              ["Level", `${u.level} · ${u.xp.toLocaleString("en-GB")} XP`],
              ["Squad", u.squad ? `${u.squad.name} (${u.squad.role})` : "None"],
              ["Badges", String(u.badges)],
              ["Challenges", `${c("active")} running · ${c("completed")} completed · ${c("failed")} failed`],
              ["Squad posts", String(u.posts)],
              ["Templates published", String(u.templates)],
              ["Reports filed", String(u.reports_filed)],
            ].map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4 border-b border-line pb-2">
                <dt className="text-ink-muted">{label}</dt>
                <dd className="text-right text-ink">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-xs text-ink-faint">Admins do not see this person&rsquo;s money amounts, proofs, dreams, chat or coach conversations.</p>
        </Card>

        <Card>
          <CardHeader title="Actions" />
          <UserControls id={u.id} name={name} suspended={Boolean(u.suspended_at)} reason={u.suspended_reason} isAdmin={u.is_admin} isSelf={u.is_self} onboarded={u.onboarded} />
          {reminder && !reminder.onboarded ? (
            <div className="mt-4">
              <OnboardingReminderOne id={u.id} name={name} state={reminder} emailReady={emailConfigured()} />
            </div>
          ) : null}
          {community ? (
            <div className="mt-4 border-t border-line pt-4">
              <p className="eyebrow mb-2">Community</p>
              <CommunityControl id={u.id} name={name} state={community} isSelf={u.is_self} />
            </div>
          ) : null}
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Reports about this person" action={<Link href="/admin/reports" className="text-sm text-primary hover:underline">Open queue</Link>} />
          {u.reports_about.length === 0 ? (
            <p className="text-sm text-ink-muted">Nobody has reported this person.</p>
          ) : (
            <ul className="space-y-3">
              {u.reports_about.map((r) => (
                <li key={r.id} className="rounded-[10px] border border-line p-3 text-sm">
                  <p className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-faint">
                    <span className="capitalize">{r.target_type}</span>
                    <span>
                      {shortDate(r.created_at)} · {r.status === "open" ? "Open" : r.resolution === "removed" ? "Removed" : "Dismissed"}
                    </span>
                  </p>
                  {r.excerpt ? <p className="mt-1.5 text-ink-muted">“{r.excerpt}”</p> : null}
                  <p className="mt-1.5 text-ink">Reason: {r.reason}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title="Admin history" />
          {u.history.length === 0 ? (
            <p className="text-sm text-ink-muted">No admin has acted on this account.</p>
          ) : (
            <ul className="space-y-3 text-sm">
              {u.history.map((h) => (
                <li key={h.id}>
                  <p className="text-ink">{ACTION_LABELS[h.action] ?? h.action}</p>
                  {h.detail ? <p className="text-ink-muted">{h.detail}</p> : null}
                  <p className="text-xs text-ink-faint">
                    {h.admin ?? "A former admin"} · {shortDate(h.created_at)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
