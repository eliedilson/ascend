import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { buttonClass } from "@/components/ui/button";
import { getT } from "@/lib/i18n/server";
import { getInviteCandidates, getInviteOverview, SQUAD_MAX_MEMBERS } from "@/lib/invite-data";
import { InviteForm } from "./invite-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Invite someone") };
}

export default async function InvitePage({ searchParams }: { searchParams: Promise<{ to?: string }> }) {
  const [overview, params, t] = await Promise.all([getInviteOverview(), searchParams, getT()]);
  const squad = overview?.squad ?? null;
  const to = /^[a-z0-9_]{3,24}$/.test(params.to ?? "") ? params.to! : null;

  // Why the form is not offered, in one calm sentence. Null: it is.
  const unavailable = !overview
    ? t("Squad invites are not available yet.")
    : !squad
      ? t("You invite people to your own squad. Start one or join one first.")
      : !squad.can_invite
        ? t("In {name}, the admins invite new people. Tell one of them who you have in mind.", { name: squad.name })
        : squad.members >= SQUAD_MAX_MEMBERS
          ? t("{name} is full: a squad holds 15 people.", { name: squad.name })
          : squad.open >= squad.max_open
            ? t("{name} has {n} open invites, which is the most a squad can have. Wait for an answer or cancel one.", { name: squad.name, n: squad.open })
            : null;

  const [known, found] = unavailable ? [[], []] : await Promise.all([getInviteCandidates(""), to ? getInviteCandidates(to) : Promise.resolve([])]);

  return (
    <div className="max-w-xl">
      <PageHeader
        eyebrow={squad ? squad.name : t("Squad")}
        title={t("Invite someone")}
        description={unavailable ? undefined : t("One person, and a few words on why. They see your squad first and decide for themselves.")}
      />
      {unavailable ? (
        <div className="rounded-[10px] bg-surface-2/60 p-4" data-invite-unavailable>
          <p className="text-sm leading-relaxed text-ink-muted">{unavailable}</p>
          <Link href={squad ? "/squad?tab=members" : "/squad"} className={buttonClass("secondary", "sm", "mt-4")}>
            {t("Go to Squad")}
          </Link>
        </div>
      ) : (
        <InviteForm known={known ?? []} preselected={(found ?? []).find((p) => p.username === to) ?? null} missing={to !== null && !(found ?? []).some((p) => p.username === to)} />
      )}
    </div>
  );
}
