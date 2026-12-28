import { libraryTitle } from "@/lib/challenge-text";
import { badgeDescription } from "@/lib/badge-text";
import { ArrowLeft, Flame, Trophy } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar } from "@/components/avatar";
import { BadgeIcon } from "@/components/badge-icon";
import { PillarChip, PillarIcon } from "@/components/pillar";
import { buttonClass } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { getPublicProfile } from "@/lib/community-data";
import { getT } from "@/lib/i18n/server";
import { getInviteOverview } from "@/lib/invite-data";
import { getSquad } from "@/lib/squad-data";
import { DREAM_CATEGORY_LABELS, type DreamCategory } from "@/lib/dreams";
import { tx } from "@/lib/plan";
import { PILLARS, PILLAR_META, isPillar } from "@/lib/pillars";
import { FollowButton, ProfileSafety } from "../../controls";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Member profile") };
}

export default async function PublicProfilePage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  if (!/^[a-z0-9_]{3,24}$/.test(username)) notFound();
  const [p, t] = await Promise.all([getPublicProfile(username), getT()]);
  if (!p) notFound();
  const name = p.display_name || p.username;
  // Offered to a member who may invite to their squad, for someone who is not in it yet.
  const [invites, squad] = p.is_self ? [null, null] : await Promise.all([getInviteOverview(), getSquad()]);
  const canInvite = Boolean(invites?.squad?.can_invite && squad && !squad.members.some((m) => m.user_id === p.id));

  return (
    <div className="space-y-6">
      <Link href="/community?tab=people" className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink">
        <ArrowLeft size={15} aria-hidden /> {t("Community")}
      </Link>

      {p.is_self && !p.is_public ? (
        <p className="rounded-[10px] border border-line bg-surface-2 px-4 py-3 text-sm text-ink-muted">
          {t("Only you can see this page. Join the community to make it visible to other members.")}
        </p>
      ) : null}

      <Card>
        <div className="flex flex-wrap items-start gap-4">
          <Avatar url={p.avatar_url} name={name} size={72} frame={p.frame} />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-2xl font-semibold tracking-tight text-ink">{name}</h1>
            <p className="text-sm text-ink-faint">@{p.username}</p>
            <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted">
              <span>
                {t("Level {n}", { n: p.level })}
                {p.level_title ? ` · ${t(p.level_title)}` : ""}
              </span>
              <span className="tabular-nums">{t.num(p.xp)} {t("XP")}</span>
              <span className="inline-flex items-center gap-1">
                <Trophy size={13} aria-hidden /> {t("{n} verified", { n: p.verified_total })}
              </span>
              {p.streak_weeks > 0 ? (
                <span className="inline-flex items-center gap-1">
                  <Flame size={13} aria-hidden /> {t("{n}-week streak", { n: p.streak_weeks })}
                </span>
              ) : null}
              <span>
                {p.followers === 1 ? t("{n} follower", { n: p.followers }) : t("{n} followers", { n: p.followers })}
              </span>
            </p>
          </div>
          {p.is_self ? (
            <Link href="/profile" className={buttonClass("secondary", "sm")}>
              {t("Edit profile")}
            </Link>
          ) : (
            <div className="flex flex-wrap items-start justify-end gap-2">
              {canInvite ? (
                <Link href={`/squad/invite?to=${p.username}`} className={buttonClass("secondary", "sm")} data-invite-to-squad>
                  {t("Invite to my squad")}
                </Link>
              ) : null}
              <FollowButton userId={p.id} following={p.following} name={name} />
            </div>
          )}
        </div>
        {p.mission_statement ? <p className="mt-5 whitespace-pre-wrap break-words leading-relaxed text-ink">{p.mission_statement}</p> : null}
        {p.bio ? <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-ink-muted">{p.bio}</p> : null}
        {p.is_self ? null : (
          <div className="mt-5 border-t border-line pt-3">
            <ProfileSafety userId={p.id} name={name} />
          </div>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title={t("Six pillars")} />
          <ul className="space-y-3">
            {PILLARS.map((pillar) => {
              const score = p.pillars[pillar] ?? 0;
              return (
                <li key={pillar} className="flex items-center gap-3">
                  <PillarIcon pillar={pillar} />
                  <span className="w-20 shrink-0 text-sm text-ink">{t(PILLAR_META[pillar].label)}</span>
                  <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-3" role="img" aria-label={t("{pillar} score {score} of 100", { pillar: t(PILLAR_META[pillar].label), score })}>
                    <span className="block h-full rounded-full" data-pillar-fill={pillar} style={{ width: `${score}%`, background: PILLAR_META[pillar].fill }} />
                  </span>
                  <span className="w-8 shrink-0 text-right tabular-nums text-xs text-ink-muted">{score}</span>
                </li>
              );
            })}
          </ul>
        </Card>

        <Card>
          <CardHeader title={`${t("Badges")}${p.badges.length ? ` · ${p.badges.length}` : ""}`} />
          {p.badges.length ? (
            <ul className="grid grid-cols-2 gap-2">
              {p.badges.map((b) => (
                <li key={b.id} className="flex items-center gap-2.5 rounded-[10px] bg-surface-2/60 px-3 py-2" title={badgeDescription(b.description, t)}>
                  <BadgeIcon icon={b.icon} size={18} className="shrink-0 text-primary" />
                  <span className="truncate text-sm text-ink">{t(b.name)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-muted">{t("No badges yet.")}</p>
          )}
        </Card>
      </div>

      <Card>
        <CardHeader title={t("Challenges")} />
        {p.running.length || p.completed.length ? (
          <ul className="divide-y divide-line">
            {p.running.map((c, i) => (
              <li key={`r${i}`} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1 break-words font-medium text-ink">{libraryTitle(c.title, t)}</span>
                  <span className="tabular-nums text-xs text-ink-muted">{c.pct}% · {t("in progress")}</span>
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {c.pillars.filter(isPillar).map((x) => (
                    <PillarChip key={x} pillar={x} />
                  ))}
                </div>
              </li>
            ))}
            {p.completed.map((c, i) => (
              <li key={`c${i}`} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1 break-words font-medium text-ink">{libraryTitle(c.title, t)}</span>
                  <span className="tabular-nums text-xs text-ink-muted">
                    {t("Verified {date}", { date: t.date(c.completed_at.slice(0, 10)) })} · +{c.xp} {t("XP")}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {c.pillars.filter(isPillar).map((x) => (
                    <PillarChip key={x} pillar={x} />
                  ))}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-muted">{p.is_self ? t("Nothing yet. Set a challenge’s visibility to Public and it appears here.") : t("{name} hasn’t shared any challenges publicly.", { name })}</p>
        )}
      </Card>

      {p.dreams.length ? (
        <Card>
          <CardHeader title={t("Dreams")} />
          <ul className="grid gap-3 sm:grid-cols-2">
            {p.dreams.map((d, i) => (
              <li key={i} className="rounded-[10px] bg-surface-2/60 p-3">
                <p className="break-words font-medium text-ink">{d.title}</p>
                <p className="mt-0.5 text-xs text-ink-faint">
                  {DREAM_CATEGORY_LABELS[d.category as DreamCategory] ? tx(t, DREAM_CATEGORY_LABELS[d.category as DreamCategory], "dream") : t("Dream")} · {d.status === "achieved" ? t("Achieved") : t("{n}% of the way", { n: d.progress })}
                </p>
                <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-surface-3" aria-hidden>
                  <span className="block h-full rounded-full bg-primary" style={{ width: `${d.status === "achieved" ? 100 : d.progress}%` }} />
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-ink-faint">{t("Costs and savings are never shown here.")}</p>
        </Card>
      ) : null}
    </div>
  );
}
