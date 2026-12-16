"use client";

import { ArrowUpRight, PartyPopper, Trophy } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CountUp } from "@/components/count-up";
import { Button, buttonClass } from "@/components/ui/button";
import { Field, Input, Notice, Textarea } from "@/components/ui/field";
import type { CompletionResult } from "@/lib/challenge-schema";
import { formatDate } from "@/lib/dates";
import { PILLAR_META, isPillar } from "@/lib/pillars";
import { abandonChallenge, completeChallenge, requestPeerVerification, deleteDraft, extendChallenge, failChallenge, startChallenge, type ActionResult } from "../actions";

type Props = {
  id: string;
  status: "draft" | "active" | "completed" | "failed" | "abandoned";
  lockedBy: { id: string; title: string } | null;
  canComplete: boolean;
  peer: boolean;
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
            Locked. This unlocks when you complete{" "}
            <Link href={`/challenges/${lockedBy.id}`} className="font-medium underline underline-offset-2">
              {lockedBy.title}
            </Link>
            .
          </Notice>
        ) : null}
        {error ? <Notice>{error}</Notice> : null}
        {panel === "delete" ? (
          <Confirm
            text="Delete this draft? This can’t be undone."
            confirm="Delete draft"
            pending={pending}
            onCancel={() => setPanel(null)}
            onConfirm={() => run(() => deleteDraft(id), () => router.push("/challenges?tab=drafts"))}
          />
        ) : (
          <div className="flex flex-wrap gap-3">
            <Button disabled={pending || Boolean(lockedBy)} onClick={() => run(() => startChallenge(id))}>
              {pending ? "Starting…" : "Start today"}
            </Button>
            <Link href={`/challenges/${id}/edit`} className={buttonClass("secondary")}>
              Edit
            </Link>
            <Button variant="ghost" disabled={pending} onClick={() => setPanel("delete")}>
              Delete draft
            </Button>
          </div>
        )}
      </div>
    );
  }

  if (status !== "active") return null;

  if (props.requested) {
    return <p className="text-sm text-ink-muted">Waiting for two squad mates to review your proof. You’ll see the result here and in the squad feed.</p>;
  }

  return (
    <div className="space-y-3">
      {error ? <Notice>{error}</Notice> : null}

      {panel === "extend" ? (
        <div className="space-y-3 rounded-[12px] border border-line bg-surface-2/60 p-4">
          <Field label="New deadline" htmlFor="extend-date" hint={`You can extend once, up to ${formatDate(props.extendMax)}.`}>
            <Input id="extend-date" type="date" min={props.extendMin} max={props.extendMax} value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <div className="flex flex-wrap gap-3">
            <Button disabled={pending} onClick={() => run(() => extendChallenge(id, date))}>
              {pending ? "Extending…" : "Extend deadline"}
            </Button>
            <Button variant="ghost" disabled={pending} onClick={() => setPanel(null)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : panel === "fail" ? (
        <div className="space-y-3 rounded-[12px] border border-line bg-surface-2/60 p-4">
          <p className="text-sm text-ink-muted">Not finishing is normal — it tells you what size of step fits your life right now. Nothing is taken away.</p>
          <Field label="What got in the way? (optional)" htmlFor="fail-note" hint="ASCEND AI uses this to suggest a smaller version.">
            <Textarea id="fail-note" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <div className="flex flex-wrap gap-3">
            <Button variant="secondary" disabled={pending} onClick={() => run(() => failChallenge(id, note))}>
              {pending ? "Saving…" : "Mark as not finished"}
            </Button>
            <Button variant="ghost" disabled={pending} onClick={() => setPanel(null)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : panel === "abandon" ? (
        <Confirm
          text="Abandon this challenge? It moves to your history and earns no XP."
          confirm="Abandon challenge"
          pending={pending}
          onCancel={() => setPanel(null)}
          onConfirm={() => run(() => abandonChallenge(id))}
        />
      ) : (
        <>
          <div className="flex flex-wrap gap-3">
            {props.peer ? (
              <Button disabled={pending || !props.canComplete} onClick={() => run(() => requestPeerVerification(id))}>
                {pending ? "Sending…" : "Ask squad to verify"}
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
              {pending ? "Verifying…" : "Mark completed"}
            </Button>
            )}
            {props.canExtend ? (
              <Button variant="secondary" disabled={pending} onClick={() => setPanel("extend")}>
                Extend once
              </Button>
            ) : null}
            <Button variant={props.overdue ? "secondary" : "ghost"} disabled={pending} onClick={() => setPanel("fail")}>
              Mark as not finished
            </Button>
            {!props.overdue ? (
              <Button variant="ghost" disabled={pending} onClick={() => setPanel("abandon")}>
                Abandon
              </Button>
            ) : null}
            <Link href={`/challenges/${id}/edit`} className={buttonClass("ghost")}>
              Edit
            </Link>
          </div>
          {props.completeHint ? <p className="text-sm text-ink-faint">{props.completeHint}</p> : null}
        </>
      )}
    </div>
  );
}

function Confirm({ text, confirm, pending, onCancel, onConfirm }: { text: string; confirm: string; pending: boolean; onCancel: () => void; onConfirm: () => void }) {
  return (
    <div className="space-y-3 rounded-[12px] border border-line bg-surface-2/60 p-4" role="group" aria-label={confirm}>
      <p className="text-sm text-ink">{text}</p>
      <div className="flex flex-wrap gap-3">
        <Button variant="danger" disabled={pending} onClick={onConfirm}>
          {pending ? "Working…" : confirm}
        </Button>
        <Button variant="ghost" disabled={pending} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function Celebration({ result, levelNames }: { result: CompletionResult; levelNames: Record<number, string> }) {
  const leveledUp = result.new_level > result.old_level;
  const pillars = result.pillars.filter(isPillar);
  const blocking = result.blocking_pillars.filter(isPillar);
  return (
    <div className="rise-in rounded-[14px] border border-success/30 bg-success/10 p-5" role="status">
      <p className="flex items-center gap-2 text-sm font-medium text-success">
        <PartyPopper size={16} aria-hidden /> Challenge verified
      </p>
      <p className="mt-3 font-mono text-4xl font-semibold tabular-nums text-ink" data-xp-awarded={result.xp_awarded}>
        <CountUp value={result.xp_awarded} prefix="+" suffix=" XP" />
      </p>
      <ul className="mt-3 space-y-1 text-sm text-ink-muted">
        <li>
          {result.base_xp.toLocaleString("en-US")} base XP
          {result.streak_bonus_pct > 0 ? ` + ${result.streak_bonus_pct}% for a ${result.streak_weeks}-week streak` : ""}
        </li>
        <li>
          +{result.pillar_points} {result.pillar_points === 1 ? "point" : "points"} in {pillars.map((p) => PILLAR_META[p].label).join(", ")}
        </li>
      </ul>
      {result.records?.length ? (
        <ul className="mt-4 space-y-1.5" data-new-records>
          {result.records.map((r) => (
            <li key={r.label} className="flex items-center gap-2 text-sm text-ink">
              <Trophy size={14} className="shrink-0 text-success" aria-hidden />
              <span>
                <span className="font-medium">New personal record.</span> {r.label}: {r.text}.
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {leveledUp ? (
        <p className="mt-4 rounded-[10px] border border-primary/30 bg-primary-soft px-3.5 py-3 text-sm text-ink">
          <span className="font-semibold">Level up.</span> You are now Level {result.new_level} · {levelNames[result.new_level] ?? ""}.
        </p>
      ) : blocking.length ? (
        <p className="mt-4 rounded-[10px] border border-warning/30 bg-warning/10 px-3.5 py-3 text-sm text-ink">
          You have the XP for Level {result.new_level + 1} · {levelNames[result.new_level + 1] ?? ""}. Raise {blocking.map((p) => PILLAR_META[p].label).join(" and ")} to unlock it —
          growth has to be balanced.
        </p>
      ) : null}
      <div className="mt-5 flex flex-wrap gap-3">
        <Link href="/dashboard" className={buttonClass("primary", "sm")}>
          Back to dashboard
        </Link>
        <Link href="/challenges/suggest" className={buttonClass("secondary", "sm")}>
          What’s next? <ArrowUpRight size={14} aria-hidden />
        </Link>
      </div>
    </div>
  );
}
