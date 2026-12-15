"use client";

import { Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Notice } from "@/components/ui/field";
import type { ProgressLog } from "@/lib/data";
import { formatDate } from "@/lib/dates";
import { deleteLog, logProgress } from "../actions";

export function ProgressLogSection({ id, unit, logs, editable, today, minDate }: { id: string; unit: string; logs: ProgressLog[]; editable: boolean; today: string; minDate: string }) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const n = Number(amount);
    if (!amount || !Number.isFinite(n) || n <= 0) return setError("Enter an amount greater than zero.");
    start(async () => {
      const result = await logProgress(id, { amount: n, note, logged_on: date });
      if (!result.ok) return setError(result.error);
      setAmount("");
      setNote("");
    });
  }

  return (
    <div>
      {editable ? (
        <form onSubmit={submit} noValidate className="space-y-3">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_1fr_2fr]">
            <Field label={`Amount (${unit})`} htmlFor="log-amount">
              <Input id="log-amount" type="number" inputMode="decimal" min={0} step="any" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </Field>
            <Field label="Date" htmlFor="log-date">
              <Input id="log-date" type="date" min={minDate} max={today} value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <div className="col-span-2 sm:col-span-1">
              <Field label="Note (optional)" htmlFor="log-note">
                <Input id="log-note" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
              </Field>
            </div>
          </div>
          {error ? <Notice>{error}</Notice> : null}
          <Button type="submit" variant="secondary" disabled={pending}>
            {pending ? "Saving…" : "Log progress"}
          </Button>
        </form>
      ) : null}

      {logs.length ? (
        <ul className={editable ? "mt-5 divide-y divide-line border-t border-line" : "divide-y divide-line"} aria-label="Progress history">
          {logs.map((log) => (
            <li key={log.id} className="flex items-start gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-ink">
                  <span className="font-mono tabular-nums">+{Number(log.amount).toLocaleString("en-US")}</span> {unit}
                  <span className="ml-2 text-ink-faint">{formatDate(log.logged_on)}</span>
                </p>
                {log.note ? <p className="mt-0.5 break-words text-sm text-ink-muted">{log.note}</p> : null}
              </div>
              {editable ? (
                <button
                  type="button"
                  disabled={pending}
                  aria-label={`Delete the entry from ${formatDate(log.logged_on)}`}
                  onClick={() =>
                    start(async () => {
                      const result = await deleteLog(id, log.id);
                      if (!result.ok) setError(result.error);
                    })
                  }
                  className="grid size-9 shrink-0 place-items-center rounded-[8px] text-ink-faint hover:bg-surface-2 hover:text-danger disabled:opacity-50"
                >
                  <Trash2 size={15} aria-hidden />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className={editable ? "mt-5 text-sm text-ink-faint" : "text-sm text-ink-faint"}>No progress logged yet.</p>
      )}
    </div>
  );
}
