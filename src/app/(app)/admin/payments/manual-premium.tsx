"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Notice } from "@/components/ui/field";
import { findPremiumMember, setPremium, type PremiumMember } from "../actions";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Give, extend or end one member's premium without a receipt: a gift, a correction, a refund. */
export function ManualPremium() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [username, setUsername] = useState("");
  const [member, setMember] = useState<PremiumMember | null>(null);
  const [until, setUntil] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const look = () =>
    start(async () => {
      setError(null);
      setDone(null);
      const result = await findPremiumMember(username);
      if (!result.ok) {
        setMember(null);
        return setError(result.error);
      }
      setMember(result.member);
    });

  const save = () =>
    start(async () => {
      setError(null);
      setDone(null);
      const result = await setPremium({ username, day: until, reason });
      if (!result.ok) return setError(result.error);
      setDone(result.until ? `@${result.username} has premium until ${day(result.until)}. They were told.` : `Premium ended for @${result.username}. They were told.`);
      setReason("");
      setMember(null);
      router.refresh();
    });

  return (
    <form
      className="space-y-4"
      data-premium-by-hand=""
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      {error ? (
        <div data-by-hand-error="">
          <Notice>{error}</Notice>
        </div>
      ) : null}
      {done ? (
        <div data-by-hand-done="">
          <Notice tone="success">{done}</Notice>
        </div>
      ) : null}

      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Field label="Username (exact, without the @)" htmlFor="premium-username">
            <Input id="premium-username" name="username" value={username} onChange={(e) => setUsername(e.target.value)} maxLength={60} autoComplete="off" autoCapitalize="none" required disabled={pending} />
          </Field>
        </div>
        <Button variant="secondary" disabled={pending || !username.trim()} onClick={look}>
          Check
        </Button>
      </div>
      {member ? (
        <p className="rounded-[10px] bg-surface-2/60 px-3.5 py-2.5 text-sm text-ink" data-by-hand-member="">
          <span className="font-medium">{member.display_name ?? member.username}</span> <span className="text-ink-muted">@{member.username}</span>
          <span className="block text-ink-muted">{member.active && member.until ? `Premium until ${day(member.until)}` : "No premium now"}</span>
        </p>
      ) : null}

      <Field label="Premium until" htmlFor="premium-until" hint="Through the end of that day (UTC). Leave it empty, or pick a past day, to end their premium.">
        <Input id="premium-until" name="until" type="date" value={until} onChange={(e) => setUntil(e.target.value)} disabled={pending} className="tabular-nums" />
      </Field>
      <Field label="Reason" htmlFor="premium-reason" hint="Kept in the admin activity log. The member is told the new date, not the reason.">
        <Input id="premium-reason" name="reason" value={reason} onChange={(e) => setReason(e.target.value)} minLength={3} maxLength={500} required disabled={pending} />
      </Field>
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? "Saving…" : until ? "Set premium" : "End premium"}
      </Button>
    </form>
  );
}
