"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { useT } from "@/lib/i18n/client";
import { updateSavings } from "../actions";

export function SavingsForm({ dreamId, saved, monthly, currency }: { dreamId: string; saved: number; monthly: number | null; currency: string }) {
  const t = useT();
  const [savedText, setSavedText] = useState(saved ? String(saved) : "");
  const [monthlyText, setMonthlyText] = useState(monthly === null ? "" : String(monthly));
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const savedAmount = savedText.trim() === "" ? 0 : Number(savedText);
    const monthlySaving = monthlyText.trim() === "" ? null : Number(monthlyText);
    if (!Number.isFinite(savedAmount) || (monthlySaving !== null && !Number.isFinite(monthlySaving))) {
      return setMessage({ ok: false, text: t("Enter numbers only.") });
    }
    start(async () => {
      const result = await updateSavings(dreamId, { saved_amount: savedAmount, monthly_saving: monthlySaving });
      setMessage(result.ok ? { ok: true, text: t("Saved.") } : { ok: false, text: result.error });
    });
  }

  return (
    <form onSubmit={submit} noValidate className="mt-5 border-t border-line pt-5">
      <div className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <Field label={t("Saved so far ({currency})", { currency })} htmlFor="savings-saved">
          <Input id="savings-saved" inputMode="decimal" value={savedText} onChange={(e) => setSavedText(e.target.value)} />
        </Field>
        <Field label={t("Setting aside monthly ({currency})", { currency })} htmlFor="savings-monthly">
          <Input id="savings-monthly" inputMode="decimal" value={monthlyText} onChange={(e) => setMonthlyText(e.target.value)} />
        </Field>
        <Button type="submit" variant="secondary" disabled={pending}>
          {pending ? t("Saving…") : t("Update")}
        </Button>
      </div>
      {message ? (
        <p role={message.ok ? "status" : "alert"} className={`mt-2 text-sm ${message.ok ? "text-success" : "text-danger"}`}>
          {message.text}
        </p>
      ) : null}
    </form>
  );
}
