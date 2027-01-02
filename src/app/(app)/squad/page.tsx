import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { getSession } from "@/lib/data";
import { todayIso } from "@/lib/dates";
import { getT } from "@/lib/i18n/server";
import { buttonClass } from "@/components/ui/button";
import { getInviteOverview, getSquadWelcome } from "@/lib/invite-data";
import { ReceivedInvites } from "./invites/received-list";
import { SquadWelcomeCard } from "./invites/welcome";
import { InvitePanel } from "./invite/invite-panel";
import { SquadAchievements } from "@/components/squad-achievements";
import { getSquadAchievements } from "@/lib/season-data";
import { getDuels, getFeed, getPendingReviews, getLeaderboard, getMessages, getMissions, getOpenReports, getPartnerState, getSquad, getSquadToday, memberName, type SquadContext } from "@/lib/squad-data";
import { Chat } from "./chat";
import { Duels } from "./duels";
import { Feed } from "./feed";
import { SquadToday } from "./today";
import { getSquadDreams } from "@/lib/dream-data";
import { Members } from "./members";
import { Missions } from "./missions";
import { NoSquad } from "./no-squad";
import { Partner } from "./partner";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Squad") };
}

const TABS = [
  { id: "feed", label: "Feed" },
  { id: "chat", label: "Chat" },
  { id: "missions", label: "Missions" },
  { id: "duels", label: "Duels" },
  { id: "leaderboard", label: "Leaderboard" },
  { id: "partner", label: "Partner" },
  { id: "members", label: "Members" },
] as const;
type Tab = (typeof TABS)[number]["id"];
/** What two or more people do together sits under one heading, so the row of sections stays short. */
const TOGETHER: Tab[] = ["missions", "duels", "partner"];
const MAIN = [
  { id: "feed", label: "Feed" },
  { id: "chat", label: "Chat" },
  { id: "together", label: "Together" },
  { id: "leaderboard", label: "Leaderboard" },
  { id: "members", label: "Members" },
] as const;

export default async function SquadPage({ searchParams }: { searchParams: Promise<{ tab?: string; period?: string }> }) {
  const [{ user }, ctx, params, t, invites] = await Promise.all([getSession(), getSquad(), searchParams, getT(), getInviteOverview()]);

  if (!ctx) {
    return (
      <div>
        <PageHeader eyebrow={t("Community")} title={t("Squad")} description={t("A private group of friends who hold each other accountable. You’re not in one yet.")} />
        {invites?.received.length ? (
          <div className="mb-6">
            <ReceivedInvites invites={invites.received} />
          </div>
        ) : null}
        <NoSquad />
      </div>
    );
  }

  const tab: Tab = TABS.some((x) => x.id === params.tab) ? (params.tab as Tab) : "feed";
  const isAdmin = ctx.role === "admin";
  const together = TOGETHER.includes(tab);
  const welcome = tab === "feed" ? await getSquadWelcome() : null;

  return (
    <div>
      <PageHeader
        eyebrow={t("Squad")}
        title={ctx.squad.name}
        description={ctx.squad.description || t.n(ctx.members.length, "{n} member", "{n} members")}
        action={
          invites?.squad?.can_invite && tab !== "members" ? (
            <Link href="/squad/invite" className={buttonClass("secondary", "sm")} data-invite-someone>
              {t("Invite someone")}
            </Link>
          ) : undefined
        }
      />

      {invites?.received.length ? (
        <div className="mb-6">
          <ReceivedInvites invites={invites.received} />
        </div>
      ) : null}

      <nav aria-label={t("Squad sections")} className="mb-5 tabs-scroll flex gap-1 overflow-x-auto border-b border-line">
        {MAIN.map((item) => {
          const current = item.id === "together" ? together : tab === item.id;
          return (
            <Link
              key={item.id}
              href={item.id === "feed" ? "/squad" : `/squad?tab=${item.id === "together" ? "missions" : item.id}`}
              aria-current={current ? "page" : undefined}
              className={cn(
                "-mb-px flex h-11 shrink-0 items-center border-b-2 px-3 text-sm font-medium transition-colors",
                current ? "border-primary text-ink" : "border-transparent text-ink-muted hover:text-ink",
              )}
            >
              {t(item.label)}
            </Link>
          );
        })}
      </nav>

      {together ? (
        <nav aria-label={t("Together")} className="mb-5 flex flex-wrap gap-1.5" data-together>
          {TOGETHER.map((id) => (
            <Link
              key={id}
              href={`/squad?tab=${id}`}
              aria-current={tab === id ? "page" : undefined}
              className={cn("flex h-9 items-center rounded-full px-3.5 text-sm font-medium transition-colors", tab === id ? "bg-surface-3 text-ink" : "text-ink-muted hover:text-ink")}
            >
              {t(TABS.find((x) => x.id === id)!.label)}
            </Link>
          ))}
        </nav>
      ) : null}

      {welcome ? (
        <div className="mb-4">
          <SquadWelcomeCard welcome={welcome} />
        </div>
      ) : null}
      {tab === "feed" ? <FeedTab ctx={ctx} me={user.id} isAdmin={isAdmin} /> : null}
      {tab === "chat" ? <Chat squadId={ctx.squad.id} initial={await getMessages(ctx)} profiles={ctx.profiles} blocked={ctx.blocked} me={user.id} isAdmin={isAdmin} /> : null}
      {tab === "missions" ? <SquadAchievements items={await getSquadAchievements()} /> : null}
      {tab === "missions" ? <Missions missions={await getMissions(ctx)} profiles={ctx.profiles} me={user.id} isAdmin={isAdmin} today={todayIso()} /> : null}
      {tab === "duels" ? (
        <Duels duels={await getDuels(ctx)} profiles={ctx.profiles} candidates={ctx.members.filter((m) => m.user_id !== user.id && m.profile && !ctx.blocked.includes(m.user_id)).map((m) => m.profile!)} me={user.id} />
      ) : null}
      {tab === "leaderboard" ? <Leaderboard ctx={ctx} me={user.id} period={params.period === "month" || params.period === "all" ? params.period : "week"} /> : null}
      {tab === "partner" ? <PartnerTab ctx={ctx} me={user.id} /> : null}
      {tab === "members" ? (
        <Members
          invite={invites?.squad ? <InvitePanel key={invites.squad.policy} squad={invites.squad} sent={invites.sent} team={invites.team} /> : null}
          dreams={await getSquadDreams()}
          squad={ctx.squad}
          members={ctx.members}
          profiles={ctx.profiles}
          me={user.id}
          isAdmin={isAdmin}
          blocked={ctx.blocked}
          reports={isAdmin ? await getOpenReports() : []}
          origin={await siteOrigin()}
        />
      ) : null}
    </div>
  );
}

async function siteOrigin(): Promise<string> {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  return `${h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https")}://${host}`;
}

async function PartnerTab({ ctx, me }: { ctx: SquadContext; me: string }) {
  const state = await getPartnerState();
  return (
    <Partner
      me={me}
      today={todayIso()}
      pair={state.pair}
      partner={state.partnerId ? (ctx.profiles[state.partnerId] ?? null) : null}
      candidates={ctx.members.filter((m) => m.user_id !== me && m.profile).map((m) => m.profile!)}
      mine={state.mine}
      theirs={state.theirs}
      deadlines={state.deadlines}
    />
  );
}

const PERIODS = [
  { id: "week", label: "This week" },
  { id: "month", label: "This month" },
  { id: "all", label: "All time" },
] as const;

async function Leaderboard({ ctx, me, period }: { ctx: SquadContext; me: string; period: "week" | "month" | "all" }) {
  const [rows, t] = await Promise.all([getLeaderboard(), getT()]);
  const xp = (r: (typeof rows)[number]) => (period === "week" ? r.xp_week : period === "month" ? r.xp_month : r.xp_total);
  const ranked = [...rows].sort((a, b) => xp(b) - xp(a) || b.streak_weeks - a.streak_weeks);

  return (
    <div>
      <div className="mb-4 flex gap-2" role="group" aria-label={t("Period")}>
        {PERIODS.map((p) => (
          <Link
            key={p.id}
            href={`/squad?tab=leaderboard&period=${p.id}`}
            aria-current={period === p.id ? "true" : undefined}
            className={cn("inline-flex h-9 items-center rounded-[8px] border px-3.5 text-sm", period === p.id ? "border-line-strong bg-surface-3 text-ink" : "border-line text-ink-muted hover:text-ink")}
          >
            {t(p.label)}
          </Link>
        ))}
      </div>
      <Card className="p-0 sm:p-0">
        <ol>
          {ranked.map((r, i) => {
            const profile = ctx.profiles[r.user_id];
            return (
              <li key={r.user_id} className={cn("flex items-center gap-3 border-b border-line px-4 py-3 last:border-b-0 sm:px-5", r.user_id === me && "bg-surface-2")}>
                <span className="w-6 shrink-0 text-center text-sm tabular-nums text-ink-faint">{i + 1}</span>
                <Avatar url={profile?.avatar_url ?? null} name={memberName(profile, t)} size={36} frame={profile?.frame} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink">
                    {memberName(profile, t)}
                    {r.user_id === me ? <span className="font-normal text-ink-faint"> {t("(you)")}</span> : null}
                  </p>
                  <p className="text-xs text-ink-faint">
                    {t("Level {n}", { n: r.level })} · {t("{n}-week streak", { n: r.streak_weeks })}{period === "month" ? ` · ${t("{n} verified", { n: r.verified_month })}` : ""}
                  </p>
                </div>
                <span className="shrink-0 text-sm tabular-nums text-ink">
                  {t.num(xp(r))} <span className="text-ink-faint">{t("XP")}</span>
                </span>
              </li>
            );
          })}
        </ol>
      </Card>
      <p className="mt-3 text-xs text-ink-faint">{t("Ranked by XP earned from verified challenges: effort and follow-through, never money.")}</p>
    </div>
  );
}

async function FeedTab({ ctx, me, isAdmin }: { ctx: SquadContext; me: string; isAdmin: boolean }) {
  const [posts, pending, today] = await Promise.all([getFeed(ctx), getPendingReviews(), getSquadToday()]);
  return (
    <div className="space-y-4">
      {today ? <SquadToday today={today} profiles={ctx.profiles} /> : null}
      <FeedList posts={posts} ctx={ctx} me={me} isAdmin={isAdmin} pending={pending} />
    </div>
  );
}

function FeedList({ posts, ctx, me, isAdmin, pending }: { posts: Awaited<ReturnType<typeof getFeed>>; ctx: SquadContext; me: string; isAdmin: boolean; pending: Awaited<ReturnType<typeof getPendingReviews>> }) {
  return <Feed posts={posts} profiles={ctx.profiles} me={me} isAdmin={isAdmin} reviews={Object.fromEntries(pending.reviews.map((r) => [r.id, r]))} media={pending.media} />;
}
