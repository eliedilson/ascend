import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar } from "@/components/avatar";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getSession } from "@/lib/data";
import { getT } from "@/lib/i18n/server";
import { getInviteDetail } from "@/lib/invite-data";
import { InviteAnswers } from "../received-list";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Squad invite") };
}

/**
 * One invite, for the person it was sent to: who asks, why (in their words), what the
 * squad is like this week, what its members would see, and then the three answers.
 */
export default async function InvitePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await getSession();
  const [detail, t] = await Promise.all([getInviteDetail(id), getT()]);

  if (!detail) notFound();
  if (detail === "not_ready") {
    return (
      <div className="max-w-2xl">
        <p className="eyebrow">{t("Squad invite")}</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink">{t("Squad invites are not available yet.")}</h1>
        <Link href="/squad" className={buttonClass("secondary", "sm", "mt-5")}>
          {t("Go to Squad")}
        </Link>
      </div>
    );
  }

  if (detail.state === "closed") {
    return (
      <div className="max-w-2xl" data-invite-detail="closed">
        <p className="eyebrow">{t("Squad invite")}</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink">{t("This invite is no longer open.")}</h1>
        <Link href="/squad" className={buttonClass("secondary", "sm", "mt-5")}>
          {t("Go to Squad")}
        </Link>
      </div>
    );
  }

  const { inviter, squad } = detail;
  const activity: string[] = [];
  if (squad.check_ins_week > 0) activity.push(t.n(squad.check_ins_week, "Members checked in {n} time in the last 7 days.", "Members checked in {n} times in the last 7 days."));
  if (squad.verified_week > 0) activity.push(t.n(squad.verified_week, "{n} challenge was verified in the last 7 days.", "{n} challenges were verified in the last 7 days."));

  return (
    <div className="max-w-2xl" data-invite-detail="open">
      <Link href="/squad" className="mb-4 inline-block text-sm text-ink-muted underline-offset-4 hover:text-ink hover:underline">
        {t("Go to Squad")}
      </Link>
      <p className="eyebrow">{t("Squad invite")}</p>
      <h1 className="mt-2 break-words text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
        {t.rich("An invite to join <squad></squad>", { squad: () => <span key="squad" data-user-content>{squad.name}</span> })}
      </h1>

      <Card className="mt-6">
        <section aria-labelledby="invite-from">
          <h2 id="invite-from" className="text-sm text-ink-muted">
            {t("Who invites you")}
          </h2>
          <div className="mt-3 flex items-center gap-3">
            <Avatar url={inviter.avatar_url} name={inviter.name} size={56} frame={inviter.frame} />
            <div className="min-w-0">
              {inviter.is_public ? (
                <Link href={`/community/u/${inviter.username}`} className="break-words text-base font-semibold text-ink underline-offset-4 hover:underline" data-user-content>
                  {inviter.name}
                </Link>
              ) : (
                <p className="break-words text-base font-semibold text-ink" data-user-content>
                  {inviter.name}
                </p>
              )}
              <p className="text-sm text-ink-muted">{t("Level {n}", { n: inviter.level })}</p>
            </div>
          </div>
          <figure className="mt-4 rounded-[10px] bg-surface-2/60 p-4">
            <figcaption className="break-words text-sm text-ink-muted">
              {t.rich("<name></name> wrote:", { name: () => <span key="name" data-user-content>{inviter.name}</span> })}
            </figcaption>
            <blockquote className="mt-1.5 whitespace-pre-wrap break-words text-lg leading-relaxed text-ink" data-invite-reason data-user-content>
              “{detail.reason}”
            </blockquote>
          </figure>
        </section>

        <section className="mt-7" aria-labelledby="invite-squad" data-squad-preview>
          <h2 id="invite-squad" className="text-sm text-ink-muted">
            {t("The squad")}
          </h2>
          <p className="mt-2 break-words text-base font-semibold text-ink" data-user-content>
            {squad.name}
          </p>
          {squad.description ? (
            <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-ink-muted" data-user-content>
              {squad.description}
            </p>
          ) : null}

          <h3 className="mt-5 text-sm font-medium text-ink">{t("{n} of {max} members", { n: squad.member_count, max: squad.max_members })}</h3>
          <ul className="mt-2.5 grid gap-2 sm:grid-cols-2" data-preview-members>
            {squad.members.map((member, index) => (
              <li key={index} className="flex min-w-0 items-center gap-3 rounded-[10px] bg-surface-2/60 px-3 py-2.5">
                <Avatar url={member.avatar_url} name={member.name} size={32} frame={member.frame} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink" data-user-content>
                    {member.name}
                  </p>
                  <p className="text-xs text-ink-muted">{t("Level {n}", { n: member.level })}</p>
                </div>
              </li>
            ))}
          </ul>

          <div className="mt-5" data-preview-activity>
            <h3 className="text-sm font-medium text-ink">{t("What the squad is doing")}</h3>
            <ul className="mt-2 space-y-1.5 text-sm leading-relaxed text-ink-muted">
              {activity.length ? activity.map((line) => <li key={line}>{line}</li>) : <li>{t("No check-ins or verified challenges in the last 7 days.")}</li>}
              {squad.shared_active > 0 ? (
                <li>{t.n(squad.shared_active, "Members share {n} running challenge with the squad.", "Members share {n} running challenges with the squad.")}</li>
              ) : null}
              {squad.missions_active > 0 ? (
                <li>
                  {squad.missions.length
                    ? t.n(squad.missions_active, "{n} squad mission is running, including:", "{n} squad missions are running, including:")
                    : t.n(squad.missions_active, "{n} squad mission is running.", "{n} squad missions are running.")}
                  {squad.missions.length ? (
                    <ul className="mt-1 list-disc space-y-0.5 pl-5">
                      {squad.missions.map((title, index) => (
                        <li key={index} className="break-words text-ink" data-user-content>
                          {title}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ) : null}
            </ul>
          </div>
        </section>

        <section className="mt-7" aria-labelledby="invite-sharing">
          <h2 id="invite-sharing" className="text-sm text-ink-muted">
            {t("If you join")}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-ink" data-sharing-statement>
            {t("Members see your name, level and XP, what you post, and the challenges you choose to share. Private challenges and money amounts stay private.")}
          </p>
        </section>

        <section className="mt-7" aria-labelledby="invite-answer">
          <h2 id="invite-answer" className="text-base font-semibold tracking-tight text-ink">
            {t("Your answer")}
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{t("Answer whenever you like.")}</p>
          <div className="mt-4">
            <InviteAnswers id={detail.id} inviterName={inviter.name} mySquad={detail.my_squad} full={squad.full} />
          </div>
        </section>
      </Card>
    </div>
  );
}
