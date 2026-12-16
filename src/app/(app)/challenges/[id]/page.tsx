import { ArrowLeft, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PillarChip } from "@/components/pillar";
import { buttonClass } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Notice } from "@/components/ui/field";
import { CADENCE_LABELS, TAG_LABELS, isChallengeTag } from "@/lib/challenge-schema";
import { cn } from "@/lib/cn";
import { getChallengeDetail, getLevels, getPublishedTemplate, getSession } from "@/lib/data";
import { getConnections } from "@/lib/integration-data";
import { appsForTag } from "@/lib/integration-meta";
import { addDays, countdownLabel, daysUntil, formatDate, todayIso } from "@/lib/dates";
import { DIFFICULTY_LABELS, PROOF_LABELS } from "@/lib/plan";
import { PauseToggle } from "@/components/rhythm-controls";
import { MOMENT_TEXT } from "@/lib/moment-text";
import { getMoments } from "@/lib/records";
import { getRhythm } from "@/lib/rhythm";
import { ChallengeActions } from "./challenge-actions";
import { ProgressLogSection } from "./progress-log";
import { ProofSection } from "./proof-section";
import { PublishControl } from "./publish-control";

export const metadata: Metadata = { title: "Challenge" };

const STATUS: Record<string, string> = { draft: "Draft", active: "Active", completed: "Completed", failed: "Didn’t finish", abandoned: "Abandoned" };

export default async function ChallengePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [detail, levels, { user }, connections, rhythm] = await Promise.all([getChallengeDetail(id), getLevels(), getSession(), getConnections(), getRhythm()]);
  const moments = await getMoments({ userChallengeId: id });
  if (!detail) notFound();
  const { row, logs, proofs, verification, lockedBy, approvals, squadSize } = detail;
  const c = row.challenge;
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
  const hasProof = proofs.length > 0;
  const canComplete = active && reached && (self || hasProof) && (!peer || squadSize >= 3);
  const completeHint = !active || canComplete
    ? null
    : !reached
      ? `Log ${(target - progress).toLocaleString("en-US")} more ${c.unit} to complete this challenge.`
      : peer && squadSize < 3
        ? "Peer verification needs a squad with at least two other members. Join or grow your squad, or edit a new challenge to use proof instead."
        : "Submit your proof below to complete this challenge.";
  const editable = active && !requested;
  const extendBase = row.deadline && row.deadline > today ? row.deadline : today;
  const closed = ["completed", "failed", "abandoned"].includes(row.status);

  return (
    <div className="rise-in max-w-3xl">
      <Link href="/challenges" className="mb-5 inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink">
        <ArrowLeft size={15} aria-hidden /> All challenges
      </Link>

      <div className="flex flex-wrap items-center gap-2">
        {c.pillars.map((p) => (
          <PillarChip key={p} pillar={p} />
        ))}
        <span
          className={cn(
            "ml-auto rounded-full border px-2.5 py-1 text-xs font-medium",
            row.status === "completed" ? "border-success/30 text-success" : active ? "border-primary/40 text-ink" : "border-line text-ink-muted",
          )}
        >
          {STATUS[row.status]}
        </span>
      </div>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{c.title}</h1>
      {c.description ? <p className="mt-2 whitespace-pre-wrap leading-relaxed text-ink-muted">{c.description}</p> : null}
      {row.goal_link ? (
        <p className="mt-3 text-sm text-ink-muted">
          <span className="text-ink-faint">Why it matters · </span>
          {row.goal_link}
        </p>
      ) : null}

      <div className="mt-6 space-y-4">
        {duel ? (
          <Notice tone="info">
            This is your side of a duel with a squad mate. First to complete it with proof wins; abandoning it hands them the duel.{" "}
            <Link href="/squad?tab=duels" className="underline underline-offset-2">
              See how it stands
            </Link>
          </Notice>
        ) : null}
        {overdue ? (
          <Notice tone="info">
            The deadline passed on {formatDate(row.deadline!)}. Nothing happens automatically — you decide: complete it with what you’ve done
            {row.extended_at ? "" : ", extend it once,"} or mark it as not finished.
          </Notice>
        ) : null}

        {active && requested ? (
          <Notice tone="info">
            With your squad for verification — {approvals} of 2 approvals so far. Progress and proof are locked until they decide.
          </Notice>
        ) : null}
        {active && !requested && row.verification_feedback ? (
          <Notice tone="info">
            <span className="font-medium">Your squad sent this back.</span> <span className="whitespace-pre-wrap">{row.verification_feedback}</span> Update your proof, then ask again.
          </Notice>
        ) : null}

        {row.status === "failed" || row.status === "abandoned" ? (
          <Card>
            <h2 className="text-base font-semibold text-ink">This one didn’t land — and that’s useful.</h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              Most people who grow miss more challenges than they finish. You got to {progress.toLocaleString("en-US")} of {target.toLocaleString("en-US")} {c.unit}. A smaller
              step you can actually keep is worth more than a big one you can’t.
            </p>
            {row.failure_note ? <p className="mt-3 border-l-2 border-line pl-3 text-sm text-ink-muted">{row.failure_note}</p> : null}
            <Link href={`/challenges/suggest?smaller=${row.id}`} className={buttonClass("primary", "sm", "mt-4")}>
              <Sparkles size={15} aria-hidden /> Suggest a smaller version
            </Link>
          </Card>
        ) : null}

        {verification ? (
          <Card>
            <CardHeader eyebrow="Verified" title={`+${verification.xp_awarded.toLocaleString("en-US")} XP earned`} />
            <p className="text-sm text-ink-muted">
              {verification.base_xp.toLocaleString("en-US")} base XP
              {verification.streak_bonus_pct > 0 ? ` + ${verification.streak_bonus_pct}% streak bonus (${verification.streak_weeks} weeks)` : ""}
              {verification.peer_bonus_pct > 0 ? ` + ${verification.peer_bonus_pct}% peer bonus` : ""} · +{verification.pillar_points}{" "}
              pillar {verification.pillar_points === 1 ? "point" : "points"} · {verification.level === "self" ? "self-verified" : verification.level === "peer" ? "verified by two squad mates" : "verified with proof"} on{" "}
              {formatDate(verification.verified_at.slice(0, 10))}
            </p>
          </Card>
        ) : null}

        <Card>
          {row.status === "draft" ? (
            <p className="text-sm text-ink-muted">
              Target: <span className="text-ink">{target.toLocaleString("en-US")} {c.unit}</span> in {c.duration_days} days. The clock starts when you start it.
            </p>
          ) : (
            <>
              <div className="flex items-end justify-between gap-3">
                <p className="font-mono text-3xl font-semibold tabular-nums text-ink">
                  {progress.toLocaleString("en-US")}
                  <span className="text-base font-normal text-ink-muted">
                    {" "}
                    / {target.toLocaleString("en-US")} {c.unit}
                  </span>
                </p>
                <p className="font-mono text-sm tabular-nums text-ink-muted">{pct}%</p>
              </div>
              <div
                className="mt-3 h-2 overflow-hidden rounded-full bg-surface-3"
                role="progressbar"
                aria-label="Progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pct}
              >
                <div className={cn("bar-fill h-full rounded-full", row.status === "completed" ? "bg-success" : "bg-primary")} style={{ width: `${pct}%` }} />
              </div>
              {moments.length ? (
                <ol className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted" data-moments>
                  {[...moments]
                    .sort((a, b) => a.percent - b.percent)
                    .map((m) => (
                      <li key={m.percent} className={cn("flex items-center gap-1.5", m.reached_on === today && "moment-in font-medium text-ink")} data-moment={m.percent}>
                        <span className="size-1.5 rounded-full bg-primary" aria-hidden />
                        {MOMENT_TEXT[m.percent]} · {m.reached_on === today ? "today" : formatDate(m.reached_on)}
                      </li>
                    ))}
                </ol>
              ) : null}
              {active && row.deadline ? (
                <p className={cn("mt-3 text-sm", overdue ? "text-danger" : days !== null && days <= 3 ? "text-warning" : "text-ink-muted")}>
                  {countdownLabel(row.deadline)} · due {formatDate(row.deadline)}
                  {row.extended_at && row.original_deadline ? <span className="text-ink-faint"> · extended from {formatDate(row.original_deadline)}</span> : null}
                </p>
              ) : null}
            </>
          )}

          <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-line pt-4 text-sm sm:grid-cols-4">
            <Fact label="Difficulty" value={`${c.difficulty} · ${DIFFICULTY_LABELS[c.difficulty]}`} />
            <Fact label="Reward" value={`${xp} XP`} />
            <Fact label="Verification" value={self ? "Self · half XP" : peer ? "Peer · +10% XP" : "Proof required"} />
            <Fact label="Type" value={duel ? "Duel" : (CADENCE_LABELS[c.cadence as keyof typeof CADENCE_LABELS] ?? c.cadence)} />
            {isChallengeTag(c.tag) ? <Fact label="Counts toward" value={TAG_LABELS[c.tag]} /> : null}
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
                  ? `Paused since ${formatDate(pausedAt.slice(0, 10))}. No reminders, and it stays out of Today. When you resume, the date moves forward by every day it was paused.`
                  : "Life happens. Pausing takes this out of Today and stops its reminders. The date moves forward by the days it was paused."}
              </p>
              <PauseToggle id={row.id} paused={Boolean(pausedAt)} size="sm" />
            </div>
          ) : null}
        </Card>

        {row.status !== "draft" ? (
          <>
            <Card>
              <CardHeader eyebrow="Progress" title={editable ? "Log progress" : "Progress history"} />
              <ProgressLogSection
                id={row.id}
                unit={c.unit}
                logs={logs}
                editable={editable}
                today={today}
                minDate={row.start_date ?? today}
                book={c.tag === "book"}
                auto={appsForTag(c.tag).length ? { on: row.auto_import, possible: appsForTag(c.tag), connected: appsForTag(c.tag).filter((a) => connections.some((x) => x.provider === a && x.status === "connected")) } : null}
              />
            </Card>
            <Card>
              <CardHeader
                eyebrow="Proof"
                title={self ? "Proof (optional)" : `Proof · ${PROOF_LABELS[c.proof_type as keyof typeof PROOF_LABELS] ?? "required"}`}
              />
              {active && !self ? <p className="-mt-2 mb-4 text-sm text-ink-muted">Proof is what turns effort into verified progress and full XP.</p> : null}
              <ProofSection id={row.id} userId={user.id} defaultKind={c.proof_type} proofs={proofs} editable={editable} />
            </Card>
          </>
        ) : null}

        {canPublish ? (
          <Card>
            <CardHeader eyebrow="Library" title={published ? "Shared as a template" : "Share as a template"} />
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
