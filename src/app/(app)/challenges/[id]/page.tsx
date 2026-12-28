import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PillarChip } from "@/components/pillar";
import { buttonClass } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Notice } from "@/components/ui/field";
import { CADENCE_LABELS, TAG_LABELS, isChallengeTag } from "@/lib/challenge-schema";
import { cn } from "@/lib/cn";
import { PILLAR_META, type Pillar } from "@/lib/pillars";
import { getChallengeDetail, getLevels, getPublishedTemplate, getSession } from "@/lib/data";
import { getConnections } from "@/lib/integration-data";
import { appsForTag } from "@/lib/integration-meta";
import { getChallengeBooks } from "@/lib/library/challenge-books";
import { moneyCountsOn, needsBudget } from "@/lib/money";
import { readingCountsAs } from "@/lib/reading";
import { addDays, countdownLabel, daysUntil, todayIso } from "@/lib/dates";
import { getT } from "@/lib/i18n/server";
import { getProgrammeOfChallenge } from "@/lib/programme-data";
import { DIFFICULTY_LABELS, PROOF_LABELS, approvalsNeeded, daysLabel, tx } from "@/lib/plan";
import { signProofFiles } from "@/lib/squad-data";
import { PauseToggle } from "@/components/rhythm-controls";
import { MOMENT_TEXT } from "@/lib/moment-text";
import { getMoments } from "@/lib/records";
import { getRhythm } from "@/lib/rhythm";
import { ChallengeActions } from "./challenge-actions";
import { ChallengeBooks } from "./challenge-books";
import { ProgressLogSection } from "./progress-log";
import { ProofSection } from "./proof-section";
import { DoItTogether } from "./do-it-together";
import { siteOrigin } from "@/lib/origin";
import { PublishControl } from "./publish-control";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Challenge") };
}

const STATUS: Record<string, string> = { draft: "Draft", active: "Active", completed: "Completed", failed: "Didn’t finish", abandoned: "Abandoned" };

export default async function ChallengePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [detail, levels, { user, supabase }, connections, rhythm, t] = await Promise.all([getChallengeDetail(id), getLevels(), getSession(), getConnections(), getRhythm(), getT()]);
  const moments = await getMoments({ userChallengeId: id });
  const programme = await getProgrammeOfChallenge(id);
  if (!detail) notFound();
  const { row, logs, proofs, verification, lockedBy, approvals, squadSize } = detail;
  const c = row.challenge;
  // A challenge started from the library carries the library's English text: show it in the person's language.
  const own = (text: string) => (c.source === "template" ? t(text) : text);
  const unit = own(c.unit);
  const duel = c.mode === "duel";
  const canPublish = c.source !== "template" && !duel;
  const published = canPublish ? await getPublishedTemplate(c.id) : null;

  const target = Number(c.target_value);
  const progress = Number(row.progress);
  const pct = target > 0 ? Math.min(100, Math.round((progress / target) * 100)) : 0;
  const active = row.status === "active";
  const today = todayIso();
  const pausedAt = active ? (rhythm.paused[row.id] ?? null) : null;
  const days = active && row.deadline && !pausedAt ? daysUntil(row.deadline) : null;
  const overdue = days !== null && days < 0;
  const self = c.verification_level === "self";
  const peer = c.verification_level === "peer";
  const requested = Boolean(row.verification_requested_at);
  const xp = self ? c.xp_reward / 2 : peer ? Math.round(c.xp_reward * 1.1) : c.xp_reward;
  const reached = progress >= target;
  // A running reading challenge measured in books or chapters: books can be chosen for it, and reading them counts.
  const reading = row.status !== "draft" && !duel ? readingCountsAs(c.tag, c.unit) : null;
  const books = reading ? await getChallengeBooks(row.id, c.pillars, t.locale) : { ready: false, chosen: [], suggested: [] };
  const hasProof = proofs.length > 0;
  const needed = approvalsNeeded(c.difficulty);
  const canComplete = active && reached && (self || hasProof) && (!peer || squadSize >= needed + 1);
  const completeHint = !active || canComplete
    ? null
    : !reached
      ? t("Log {amount} more {unit} to complete this challenge.", { amount: t.num(target - progress), unit })
      : peer && squadSize < needed + 1
        ? needed > 1
          ? t("Peer verification needs a squad with at least two other members. Join or grow your squad, or edit a new challenge to use proof instead.")
          : t("Squad verification needs a squad with at least one other member. Join or grow your squad, or edit a new challenge to use proof instead.")
        : t("Submit your proof below to complete this challenge.");
  const editable = active && !requested;
  const extendBase = row.deadline && row.deadline > today ? row.deadline : today;
  const closed = ["completed", "failed", "abandoned"].includes(row.status);

  return (
    <div className="max-w-3xl">
      <Link href="/challenges" className="mb-5 inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink">
        <ArrowLeft size={15} aria-hidden /> {t("All challenges")}
      </Link>

      <div className="flex flex-wrap items-center gap-2">
        {c.pillars.map((p) => (
          <PillarChip key={p} pillar={p} />
        ))}
        <span
          className={cn(
            "ml-auto rounded-[8px] border px-2.5 py-1 text-xs font-medium",
            row.status === "completed" ? "border-line text-ink-muted" : active ? "border-primary/40 text-ink" : "border-line text-ink-muted",
          )}
        >
          {tx(t, STATUS[row.status], "challenge")}
        </span>
      </div>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{own(c.title)}</h1>
      {c.description ? <p className="mt-2 whitespace-pre-wrap leading-relaxed text-ink-muted">{own(c.description)}</p> : null}
      {c.tag === "book" ? (
        <p className="mt-3 text-sm">
          {/* The search starts from the challenge's title without its verb: "Read “Walden”" looks for "Walden". */}
          <Link href={`/library?q=${encodeURIComponent(own(c.title).replace(/^(read|finish|ler|lê|termina|terminar)\s+/i, "").replace(/[“”"«»]/g, "").trim().slice(0, 80))}`} className="text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink-muted" data-read-in-library="">
            {t("Read it in the Library")}
          </Link>
        </p>
      ) : null}
      {programme ? (
        <p className="mt-3 text-sm text-ink-muted" data-challenge-programme>
          <span className="text-ink-faint">{t("30-day programme")} · </span>
          <Link href={`/programmes/${programme.id}`} className="text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink-muted">
            {t(programme.title)}
          </Link>
          {" · "}
          {t("Week {n}", { n: programme.week })}
        </p>
      ) : null}
      {row.goal_link ? (
        <p className="mt-3 text-sm text-ink-muted">
          <span className="text-ink-faint">{t("Why it matters")} · </span>
          {/* A duel's reason is the sentence the database writes when the duel is accepted. */}
          {duel ? t(row.goal_link) : row.goal_link}
        </p>
      ) : null}

      <div className="mt-6 space-y-4">
        {duel ? (
          <Notice tone="info">
            {t("This is your side of a duel with a squad mate. First to complete it with proof wins; abandoning it hands them the duel.")}{" "}
            <Link href="/squad?tab=duels" className="underline underline-offset-2">
              {t("See how it stands")}
            </Link>
          </Notice>
        ) : null}
        {overdue ? (
          <Notice tone="info">
            {row.extended_at
              ? t("The deadline passed on {date}. Nothing happens automatically. You decide: complete it with what you’ve done or mark it as not finished.", { date: t.date(row.deadline!) })
              : t("The deadline passed on {date}. Nothing happens automatically. You decide: complete it with what you’ve done, extend it once, or mark it as not finished.", { date: t.date(row.deadline!) })}
          </Notice>
        ) : null}

        {active && requested ? (
          <Notice tone="info">
            {needed > 1
              ? t("With your squad for verification: {approvals} of 2 approvals so far. Progress and proof are locked until they decide.", { approvals })
              : t("With your squad: one squad mate confirms it. Progress and proof are locked until they answer.")}
          </Notice>
        ) : null}
        {active && !requested && row.verification_feedback ? (
          <Notice tone="info">
            <span className="font-medium">{t("Your squad sent this back.")}</span> <span className="whitespace-pre-wrap">{row.verification_feedback}</span> {t("Update your proof, then ask again.")}
          </Notice>
        ) : null}

        {row.status === "failed" || row.status === "abandoned" ? (
          <Card>
            <h2 className="text-base font-semibold text-ink">{t("This one didn’t land, and that’s useful.")}</h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              {t("Most people who grow miss more challenges than they finish. You got to {progress} of {target} {unit}. A smaller step you can actually keep is worth more than a big one you can’t.", {
                progress: t.num(progress),
                target: t.num(target),
                unit,
              })}
            </p>
            {row.failure_note ? <p className="mt-3 border-l-2 border-line pl-3 text-sm text-ink-muted">{row.failure_note}</p> : null}
            <Link href={`/challenges/suggest?smaller=${row.id}`} className={buttonClass("primary", "sm", "mt-4")}>
              {t("Suggest a smaller version")}
            </Link>
          </Card>
        ) : null}

        {verification ? (
          <Card>
            <CardHeader title={t("+{xp} XP earned", { xp: t.num(verification.xp_awarded) })} />
            <p className="text-sm text-ink-muted">
              {t("{xp} base XP", { xp: t.num(verification.base_xp) })}
              {verification.streak_bonus_pct > 0 ? ` + ${verification.streak_weeks > 0 ? t("{pct}% streak bonus ({weeks} weeks)", { pct: verification.streak_bonus_pct, weeks: verification.streak_weeks }) : t("{pct}% streak bonus", { pct: verification.streak_bonus_pct })}` : ""}
              {verification.peer_bonus_pct > 0 ? ` + ${t("{pct}% peer bonus", { pct: verification.peer_bonus_pct })}` : ""} ·{" "}
              {t.n(verification.pillar_points, "+{n} pillar point", "+{n} pillar points", { n: String(verification.pillar_points) })} ·{" "}
              {verification.level === "self"
                ? t("self-verified on {date}", { date: t.date(verification.verified_at) })
                : verification.level === "peer"
                  ? t("verified by your squad on {date}", { date: t.date(verification.verified_at) })
                  : t("verified with proof on {date}", { date: t.date(verification.verified_at) })}
            </p>
          </Card>
        ) : null}

        <Card>
          {row.status === "draft" ? (
            <p className="text-sm text-ink-muted">
              {t.rich(
                "Target: <b>{target} {unit}</b> in {days}. The clock starts when you start it.",
                {
                  b: (text) => (
                    <span key="target" className="text-ink">
                      {text}
                    </span>
                  ),
                },
                { target: t.num(target), unit, days: daysLabel(c.duration_days, t) },
              )}
            </p>
          ) : (
            <>
              <div className="flex items-end justify-between gap-3">
                <p className="text-3xl font-semibold tabular-nums text-ink">
                  {t.num(progress)}
                  <span className="text-base font-normal text-ink-muted">
                    {" "}
                    / {t.num(target)} {unit}
                  </span>
                </p>
                <p className="text-sm tabular-nums text-ink-muted">{pct}%</p>
              </div>
              <div
                className="mt-3 h-2 overflow-hidden rounded-full bg-surface-3"
                role="progressbar"
                aria-label={t("Progress")}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pct}
              >
                <div className="bar-fill h-full rounded-full" data-pillar-fill={c.pillars[0]} style={{ width: `${pct}%`, background: PILLAR_META[c.pillars[0] as Pillar]?.fill ?? "var(--primary)" }} />
              </div>
              {moments.length ? (
                <ol className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted" data-moments>
                  {[...moments]
                    .sort((a, b) => a.percent - b.percent)
                    .map((m) => (
                      <li key={m.percent} className={cn("flex items-center gap-1.5", m.reached_on === today && "moment-in font-medium text-ink")} data-moment={m.percent}>
                        <span className="size-1.5 rounded-full bg-primary" aria-hidden />
                        {t(MOMENT_TEXT[m.percent])} · {m.reached_on === today ? t("today") : t.date(m.reached_on)}
                      </li>
                    ))}
                </ol>
              ) : null}
              {active && row.deadline ? (
                <p className={cn("mt-3 text-sm", overdue ? "text-danger" : days !== null && days <= 3 ? "text-warning" : "text-ink-muted")}>
                  {countdownLabel(row.deadline, t)} · {t("due {date}", { date: t.date(row.deadline) })}
                  {row.extended_at && row.original_deadline ? <span className="text-ink-faint"> · {t("extended from {date}", { date: t.date(row.original_deadline) })}</span> : null}
                </p>
              ) : null}
            </>
          )}

          <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-line pt-4 text-sm sm:grid-cols-4">
            <Fact label={t("Difficulty")} value={`${c.difficulty} · ${t(DIFFICULTY_LABELS[c.difficulty])}`} />
            <Fact label={t("Reward")} value={`${xp} ${t("XP")}`} />
            <Fact label={t("Verification")} value={self ? t("Self · half XP") : peer ? t("Peer · +10% XP") : t("Proof required")} />
            <Fact label={t("Type")} value={duel ? t("Duel") : t(CADENCE_LABELS[c.cadence as keyof typeof CADENCE_LABELS] ?? c.cadence)} />
            {isChallengeTag(c.tag) ? <Fact label={t("Counts toward")} value={t(TAG_LABELS[c.tag])} /> : null}
          </dl>

          {/* Always mounted, so the moment of completion is not lost when the page refreshes around it. */}
          {(
            <div className={closed ? "empty:hidden mt-5" : "mt-5 border-t border-line pt-5"}>
              <ChallengeActions
                id={row.id}
                status={row.status}
                lockedBy={lockedBy}
                canComplete={canComplete}
                peer={peer}
                needed={needed}
                requested={requested}
                completeHint={completeHint}
                canExtend={active && !row.extended_at}
                extendMin={addDays(extendBase, 1)}
                extendMax={addDays(extendBase, c.duration_days)}
                overdue={overdue}
                levelNames={Object.fromEntries(levels.map((l) => [l.level, l.title]))}
              />
            </div>
          )}
          {active && rhythm.ready && !requested ? (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5" data-pause-row>
              <p className="min-w-0 flex-1 text-sm leading-relaxed text-ink-muted">
                {pausedAt
                  ? t("Paused since {date}. No reminders, and it stays out of Today. When you resume, the date moves forward by every day it was paused.", { date: t.date(pausedAt) })
                  : t("Life happens. Pausing takes this out of Today and stops its reminders. The date moves forward by the days it was paused.")}
              </p>
              <PauseToggle id={row.id} paused={Boolean(pausedAt)} size="sm" />
            </div>
          ) : null}
        </Card>

        {reading && books.ready && (editable || books.chosen.length) ? (
          <Card>
            <CardHeader title={t("Books for this challenge")} />
            <ChallengeBooks id={row.id} counts={reading} chosen={books.chosen} suggested={books.suggested} editable={editable} />
          </Card>
        ) : null}

        {row.status !== "draft" ? (
          <>
            <Card>
              <CardHeader title={editable ? t("Log progress") : t("Progress history")} />
              <ProgressLogSection
                id={row.id}
                unit={unit}
                logs={logs}
                editable={editable}
                today={today}
                minDate={row.start_date ?? today}
                book={c.tag === "book"}
                money={moneyCountsOn(c.tag, c.unit) ? { on: row.auto_import, budget: needsBudget(c.unit) } : null}
                auto={appsForTag(c.tag).length ? { on: row.auto_import, possible: appsForTag(c.tag), connected: appsForTag(c.tag).filter((a) => connections.some((x) => x.provider === a && x.status === "connected")) } : null}
              />
            </Card>
            <Card>
              <CardHeader
                title={self ? t("Proof (optional)") : t("Proof · {kind}", { kind: t(PROOF_LABELS[c.proof_type as keyof typeof PROOF_LABELS] ?? "required") })}
              />
              {active && !self ? <p className="-mt-2 mb-4 text-sm text-ink-muted">{t("Proof is what turns effort into verified progress and full XP.")}</p> : null}
              <ProofSection id={row.id} userId={user.id} defaultKind={c.proof_type} proofs={proofs} editable={editable} media={await signProofFiles(proofs)} />
            </Card>
          </>
        ) : null}

        {active && !duel ? (
          <Card>
            <CardHeader title={t("Do it with someone")} />
            <DoItTogether
              id={row.id}
              title={own(c.title)}
              origin={await siteOrigin()}
              inSquad={squadSize > 0}
              initialToken={((await supabase.from("challenge_invites").select("token").eq("user_challenge_id", row.id).maybeSingle()).data?.token as string | undefined) ?? null}
            />
          </Card>
        ) : null}

        {canPublish ? (
          <Card>
            <CardHeader title={published ? t("Shared as a template") : t("Share as a template")} />
            <div className="-mt-2">
              <PublishControl id={row.id} published={published} />
            </div>
          </Card>
        ) : null}
      </div>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-ink-faint">{label}</dt>
      <dd className="mt-0.5 text-ink">{value}</dd>
    </div>
  );
}
