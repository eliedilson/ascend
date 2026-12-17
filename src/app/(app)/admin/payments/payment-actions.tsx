"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { decidePayment, voidPayment } from "../actions";

type Step = "approve" | "reject" | "void" | null;

/** Approve or reject a waiting receipt; void an approved payment. Each asks once, in place. */
export function PaymentActions({ id, status, months }: { id: string; status: "pending" | "approved"; months: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [step, setStep] = useState<Step>(null);
  const [length, setLength] = useState(String(months));
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const run = (action: () => Promise<{ ok: true } | { ok: false; error: string }>) =>
    start(async () => {
      setError(null);
      const result = await action();
      if (!result.ok) return setError(result.error);
      setStep(null);
      setReason("");
      router.refresh();
    });
  const open = (next: Step) => {
    setError(null);
    setStep(next);
  };
  const reasonField = (label: string, hint: string) => (
    <Field label={label} htmlFor={`reason-${id}`} hint={hint}>
      <Textarea id={`reason-${id}`} data-reason="" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} disabled={pending} className="min-h-20!" />
    </Field>
  );

  return (
    <div className="mt-4 border-t border-line pt-4" data-payment-actions="">
      {step === null ? (
        <div className="flex flex-wrap gap-2">
          {status === "pending" ? (
            <>
              <Button size="sm" data-approve="" onClick={() => open("approve")}>
                Approve…
              </Button>
              <Button variant="danger" size="sm" data-reject="" onClick={() => open("reject")}>
                Reject…
              </Button>
            </>
          ) : (
            <Button variant="danger" size="sm" data-void="" onClick={() => open("void")}>
              Void…
            </Button>
          )}
        </div>
      ) : null}

      {step === "approve" ? (
        <div className="space-y-3">
          <div className="max-w-40">
            <Field label="Months of premium" htmlFor={`months-${id}`} hint="From the plan. Change it if they paid for more or less.">
              <Input id={`months-${id}`} data-months="" type="number" inputMode="numeric" min={1} max={36} step={1} value={length} onChange={(e) => setLength(e.target.value)} disabled={pending} className="tabular-nums" />
            </Field>
          </div>
          <p className="text-sm text-ink">Premium starts now, or when their current premium ends. The member is told and gets a confirmation. Approve it?</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={pending} data-confirm="" onClick={() => run(() => decidePayment({ id, approve: true, months: Number(length) }))}>
              {pending ? "Approving…" : "Yes, approve"}
            </Button>
            <Button variant="ghost" size="sm" disabled={pending} onClick={() => setStep(null)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}

      {step === "reject" ? (
        <div className="space-y-3">
          {reasonField("Reason for rejecting", "The member sees this. Say what is missing or wrong, plainly.")}
          <div className="flex flex-wrap gap-2">
            <Button variant="danger" size="sm" disabled={pending} data-confirm="" onClick={() => run(() => decidePayment({ id, approve: false, reason }))}>
              {pending ? "Rejecting…" : "Yes, reject"}
            </Button>
            <Button variant="ghost" size="sm" disabled={pending} onClick={() => setStep(null)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}

      {step === "void" ? (
        <div className="space-y-3">
          {reasonField("Reason for voiding", "The member sees this. The time this payment added is removed from their premium.")}
          <div className="flex flex-wrap gap-2">
            <Button variant="danger" size="sm" disabled={pending} data-confirm="" onClick={() => run(() => voidPayment(id, reason))}>
              {pending ? "Voiding…" : "Yes, void it"}
            </Button>
            <Button variant="ghost" size="sm" disabled={pending} onClick={() => setStep(null)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}

      {error ? (
        <p className="mt-2 text-sm text-danger" role="alert" data-payment-error="">
          {error}
        </p>
      ) : null}
    </div>
  );
}
