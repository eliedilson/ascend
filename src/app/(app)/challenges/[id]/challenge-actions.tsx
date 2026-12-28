"use client";

import { ArrowUpRight, Check, Trophy } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CountUp } from "@/components/count-up";
import { Button, buttonClass } from "@/components/ui/button";
import { Field, Input, Notice, Textarea } from "@/components/ui/field";
import type { CompletionResult } from "@/lib/challenge-schema";
import { useT } from "@/lib/i18n/client";
import { PILLAR_META, isPillar } from "@/lib/pillars";
import { abandonChallenge, completeChallenge, requestPeerVerification, deleteDraft, extendChallenge, failChallenge, startChallenge, type ActionResult } from "../actions";

type Props = {
  id: string;
  status: "draft" | "active" | "completed" | "failed" | "abandoned";
  lockedBy: { id: string; title: string } | null;
  canComplete: boolean;
  peer: boolean;
  /** Squad mates who must confirm a squad-verified challenge. */
  needed: number;
  requested: boolean;
  completeHint: string | null;
  canExtend: boolean;
  extendMin: string;
  extendMax: string;
  overdue: boolean;
  levelNames: Record<number, string>;
};

export function ChallengeActions(props: Props) {
  const { id, status, lockedBy } = props;
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [panel, setPanel] = useState<"extend" | "fail" | "abandon" | "delete" | null>(null);
  const [date, setDate] = useState(props.extendMax);
  const [note, setNote] = useState("");
  const [celebration, setCelebration] = useState<CompletionResult | null>(null);

  const run = (action: () => Promise<ActionResult>, after?: () => void) => {
    setError(null);
    start(async () => {
      const result = await action();
      if (!result.ok) return setError(result.error);
      setPanel(null);
      after?.();
    });
  };

  if (celebration) return <Celebration result={celebration} levelNames={props.levelNames} />;

  if (status === "draft") {
    return (
      <div className="space-y-3">
        {lockedBy ? (
          <Notice tone="info">
            {t.rich(
              "Locked. This unlocks when you complete <a>{title}</a>.",
              {
                a: (text) => (
                  <Link key="locked-by" href={`/challenges/${lockedBy.id}`} className="font-medium underline underline-offset-2">
                    {text}
                  </Link>
                ),
              },
              { title: lockedBy.title },
            )}
          </Notice>
        ) : null}
        {error ? <Notice>{error}</Notice> : null}
        {panel === "delete" ? (
          <Confirm
            text={t("Delete this draft? This can’t be undone.")}
            confirm={t("Delete draft")}
            pending={pending}
            onCancel={() => setPanel(null)}
            onConfirm={() => run(() => deleteDraft(id), () => router.push("/challenges?tab=drafts"))}
          />
        ) : (
          <div className="flex flex-wrap gap-3">
            <Button disabled={pending || Boolean(lockedBy)} onClick={() => run(() => startChallenge(id))}>
              {pending ? t("Starting…") : t("Start today")}
            </Button>
            <Link href={`/challenges/${id}/edit`} className={buttonClass("secondary")}>
              {t("Edit")}
            </Link>
            <Button variant="ghost" disabled={pending} onClick={() => setPanel("delete")}>
              {t("Delete draft")}
            </Button>
          </div>
        )}
      </div>
    );
  }

  if (status !== "active") return null;

  if (props.requested) {
    return (
      <p className="text-sm text-ink-muted">
        {props.needed > 1
          ? t("Waiting for two squad mates to review your proof. You’ll see the result here and in the squad feed.")
          : t("Waiting for a squad mate to confirm your proof. You’ll see the result here and in the squad feed.")}
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {error ? <Notice>{error}</Notice> : null}

      {panel === "extend" ? (
        <div className="space-y-3 rounded-[10px] bg-surface-2/60 p-4">
          <Field label={t("New deadline")} htmlFor="extend-date" hint={t("You can extend once, up to {date}.", { date: t.date(props.extendMax) })}>
            <Input id="extend-date" type="date" min={props.extendMin} max={props.extendMax} value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <div className="flex flex-wrap gap-3">
            <Button disabled={pending} onClick={() => run(() => extendChallenge(id, date))}>
              {pending ? t("Extending…") : t("Extend deadline")}
            </Button>
            <Button variant="ghost" disabled={pending} onClick={() => setPanel(null)}>
              {t("Cancel")}
            </Button>
          </div>
        </div>
      ) : panel === "fail" ? (
        <div className="space-y-3 rounded-[10px] bg-surface-2/60 p-4">
          <p className="text-sm text-ink-muted">{t("Not finishing is normal. It tells you what size of step fits your life right now. Nothing is taken away.")}</p>
          <Field label={t("What got in the way? (optional)")} htmlFor="fail-note" hint={t("ASCEND AI uses this to suggest a smaller version.")}>
            <Textarea id="fail-note" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <div className="flex flex-wrap gap-3">
            <Button variant="secondary" disabled={pending} onClick={() => run(() => failChallenge(id, note))}>
              {pending ? t("Saving…") : t("Mark as not finished")}
            </Button>
            <Button variant="ghost" disabled={pending} onClick={() => setPanel(null)}>
              {t("Cancel")}
            </Button>
          </div>
        </div>
      ) : panel === "abandon" ? (
        <Confirm
          text={t("Abandon this challenge? It moves to your history and earns no XP.")}
          confirm={t("Abandon challenge")}
          pending={pending}
          onCancel={() => setPanel(null)}
          onConfirm={() => run(() => abandonChallenge(id))}
        />
      ) : (
        <>
          <div className="flex flex-wrap gap-3">
            {props.peer ? (
              <Button disabled={pending || !props.canComplete} onClick={() => run(() => requestPeerVerification(id))}>
                {pending ? t("Sending…") : t("Ask squad to verify")}
              </Button>
            ) : (
            <Button
              disabled={pending || !props.canComplete}
              onClick={() => {
                setError(null);
                start(async () => {
                  const result = await completeChallenge(id);
                  if (!result.ok) return setError(result.error);
                  setCelebration(result.result);
                });
              }}
            >
              {pending ? t("Verifying…") : t("Mark completed")}
            </Button>
            )}
            {props.canExtend ? (
              <Button variant="secondary" disabled={pending} onClick={() => setPanel("extend")}>
                {t("Extend once")}
              </Button>
            ) : null}
            <Button variant={props.overdue ? "secondary" : "ghost"} disabled={pending} onClick={() => setPanel("fail")}>
              {t("Mark as not finished")}
            </Button>
            {!props.overdue ? (
              <Button variant="ghost" disabled={pending} onClick={() => setPanel("abandon")}>
                {t("Abandon")}
              </Button>
            ) : null}
            <Link href={`/challenges/${id}/edit`} className={buttonClass("ghost")}>
              {t("Edit")}
            </Link>
          </div>
          {props.completeHint ? <p className="text-sm text-ink-faint">{props.completeHint}</p> : null}
        </>
      )}
    </div>
  );
}

function Confirm({ text, confirm, pending, onCancel, onConfirm }: { text: string; confirm: string; pending: boolean; onCancel: () => void; onConfirm: () => void }) {
  const t = useT();
  return (
    <div className="space-y-3 rounded-[10px] bg-surface-2/60 p-4" role="group" aria-label={confirm}>
      <p className="text-sm text-ink">{text}</p>
      <div className="flex flex-wrap gap-3">
        <Button variant="danger" disabled={pending} onClick={onConfirm}>
          {pending ? t("Working…") : confirm}
        </Button>
        <Button variant="ghost" disabled={pending} onClick={onCancel}>
          {t("Cancel")}
        </Button>
      </div>
    </div>
  );
}

function Celebration({ result, levelNames }: { result: CompletionResult; levelNames: Record<number, string> }) {
  const t = useT();
  const leveledUp = result.new_level > result.old_level;
  const pillars = result.pillars.filter(isPillar);
  const blocking = result.blocking_pillars.filter(isPillar);
  return (
    <div className="rounded-[14px] border border-line-strong bg-surface p-5" role="status">
      <p className="flex items-center gap-2 text-sm font-medium text-ink">
        <Check size={16} className="text-ink-muted" aria-hidden /> {t("Challenge verified")}
      </p>
      <p className="mt-3 text-4xl font-semibold tabular-nums text-ink" data-xp-awarded={result.xp_awarded}>
        <CountUp value={result.xp_awarded} prefix="+" suffix={` ${t("XP")}`} />
      </p>
      <ul className="mt-3 space-y-1 text-sm text-ink-muted">
        <li>
          {t("{xp} base XP", { xp: t.num(result.base_xp) })}
          {result.streak_bonus_pct > 0 ? ` + ${result.streak_weeks > 0 ? t("{pct}% for a {weeks}-week streak", { pct: result.streak_bonus_pct, weeks: result.streak_weeks }) : t("{pct}% streak bonus", { pct: result.streak_bonus_pct })}` : ""}
        </li>
        <li>
          {t.n(result.pillar_points, "+{n} point in {pillars}", "+{n} points in {pillars}", { n: String(result.pillar_points), pillars: pillars.map((p) => t(PILLAR_META[p].label)).join(", ") })}
        </li>
      </ul>
      {result.records?.length ? (
        <ul className="mt-4 space-y-1.5" data-new-records>
          {result.records.map((r) => (
            <li key={r.label} className="flex items-center gap-2 text-sm text-ink">
              <Trophy size={14} className="shrink-0 text-ink-muted" aria-hidden />
              <span>
                <span className="font-medium">{t("New personal record.")}</span> {r.label}: {r.text}.
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {leveledUp ? (
        <p className="mt-4 rounded-[10px] bg-surface-2 px-3.5 py-3 text-sm text-ink">
          <span className="font-semibold">{t("Level up.")}</span> {t("You are now Level {level} · {name}.", { level: result.new_level, name: t(levelNames[result.new_level] ?? "") })}
        </p>
      ) : blocking.length ? (
        <p className="mt-4 rounded-[10px] bg-surface-2 px-3.5 py-3 text-sm text-ink">
          {t("You have the XP for Level {level} · {name}. Raise {pillars} to unlock it. Growth has to be balanced.", {
            level: result.new_level + 1,
            name: t(levelNames[result.new_level + 1] ?? ""),
            pillars: blocking.map((p) => t(PILLAR_META[p].label)).join(t(" and ")),
          })}
        </p>
      ) : null}
      <div className="mt-5 flex flex-wrap gap-3">
        <Link href="/dashboard" className={buttonClass("primary", "sm")}>
          {t("Back to dashboard")}
        </Link>
        <Link href="/challenges/suggest" className={buttonClass("secondary", "sm")}>
          {t("What’s next?")} <ArrowUpRight size={14} aria-hidden />
        </Link>
      </div>
    </div>
  );
}
