"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input, Notice, Select, Textarea } from "@/components/ui/field";
import { useT } from "@/lib/i18n/client";
import { DREAM_CATEGORIES, DREAM_CATEGORY_LABELS, dreamFormSchema, type DreamCategory } from "@/lib/dreams";
import { tx } from "@/lib/plan";
import { createDream, updateDream } from "./actions";

export type DreamFormValues = {
  title: string;
  description: string;
  category: DreamCategory;
  target_date: string;
  visibility: "private" | "squad" | "public";
  currency: string;
  estimated_cost: string;
  saved_amount: string;
  monthly_saving: string;
};

export const EMPTY_DREAM: DreamFormValues = {
  title: "",
  description: "",
  category: "car",
  target_date: "",
  visibility: "private",
  currency: "USD",
  estimated_cost: "",
  saved_amount: "",
  monthly_saving: "",
};

const amount = (s: string) => (s.trim() === "" ? null : Number(s));

export function DreamForm({ initial, dreamId }: { initial: DreamFormValues; dreamId?: string }) {
  const router = useRouter();
  const t = useT();
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState<Partial<Record<keyof DreamFormValues, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [building, setBuilding] = useState(false);
  const [pending, start] = useTransition();
  const busy = pending || building;
  const set = <K extends keyof DreamFormValues>(key: K, value: DreamFormValues[K]) => setV((s) => ({ ...s, [key]: value }));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const numbers = { estimated_cost: amount(v.estimated_cost), saved_amount: amount(v.saved_amount) ?? 0, monthly_saving: amount(v.monthly_saving) };
    const bad = (Object.entries(numbers) as [keyof DreamFormValues, number | null][]).find(([, n]) => n !== null && !Number.isFinite(n));
    if (bad) return setErrors({ [bad[0]]: t("Enter a number.") });
    const parsed = dreamFormSchema.safeParse({ ...v, ...numbers, target_date: v.target_date || null });
    if (!parsed.success) {
      const next: typeof errors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof DreamFormValues;
        next[key] ??= t(issue.message);
      }
      return setErrors(next);
    }
    setErrors({});

    start(async () => {
      if (dreamId) {
        const result = await updateDream(dreamId, parsed.data);
        if (!result.ok) return setError(result.error);
        router.push(`/dreams/${dreamId}`);
        return;
      }
      const result = await createDream(parsed.data);
      if (!result.ok) return setError(result.error);
      // The dream is saved. Build its roadmap before showing it; if that fails the page offers a retry.
      setBuilding(true);
      await fetch(`/api/dreams/${result.id}/roadmap`, { method: "POST" }).catch(() => null);
      router.push(`/dreams/${result.id}`);
    });
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Card>
        <CardHeader eyebrow={t("The dream")} title={t("What do you want to make real?")} />
        <div className="space-y-4">
          <Field label={t("Name your dream")} htmlFor="title" error={errors.title}>
            <Input id="title" maxLength={120} placeholder={t("e.g. Buy my first home")} value={v.title} onChange={(e) => set("title", e.target.value)} />
          </Field>
          <Field label={t("Why it matters and what it looks like")} htmlFor="description" error={errors.description} hint={t("The more specific you are, the better the roadmap.")}>
            <Textarea id="description" maxLength={2000} value={v.description} onChange={(e) => set("description", e.target.value)} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("Kind of dream")} htmlFor="category" error={errors.category}>
              <Select id="category" value={v.category} onChange={(e) => set("category", e.target.value as DreamCategory)}>
                {DREAM_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {tx(t, DREAM_CATEGORY_LABELS[c], "dream")}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t("Target date")} htmlFor="target_date" error={errors.target_date} hint={t("Optional.")}>
              <Input id="target_date" type="date" value={v.target_date} onChange={(e) => set("target_date", e.target.value)} />
            </Field>
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader eyebrow={t("Private")} title={t("The money side")} />
        <p className="-mt-2 mb-4 text-sm text-ink-muted">
          {t("Optional, and only ever visible to you. These numbers are never shown to your squad, whatever the sharing setting below.")}
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("Estimated cost")} htmlFor="estimated_cost" error={errors.estimated_cost} hint={t("Leave empty if you don’t know yet.")}>
            <Input id="estimated_cost" inputMode="decimal" value={v.estimated_cost} onChange={(e) => set("estimated_cost", e.target.value)} />
          </Field>
          <Field label={t("Currency")} htmlFor="currency" error={errors.currency} hint={t("Three letters, e.g. USD, EUR, ZMW.")}>
            <Input id="currency" maxLength={3} className="uppercase" value={v.currency} onChange={(e) => set("currency", e.target.value.toUpperCase())} />
          </Field>
          <Field label={t("Already saved")} htmlFor="saved_amount" error={errors.saved_amount}>
            <Input id="saved_amount" inputMode="decimal" value={v.saved_amount} onChange={(e) => set("saved_amount", e.target.value)} />
          </Field>
          <Field label={t("What you can set aside each month")} htmlFor="monthly_saving" error={errors.monthly_saving}>
            <Input id="monthly_saving" inputMode="decimal" value={v.monthly_saving} onChange={(e) => set("monthly_saving", e.target.value)} />
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader eyebrow={t("Sharing")} title={t("Who can see this dream")} />
        <Field label={t("Visibility")} htmlFor="visibility" hint={t("Squad mates see the title and progress only. Costs, savings and the roadmap stay private.")}>
          <Select id="visibility" value={v.visibility} onChange={(e) => set("visibility", e.target.value as DreamFormValues["visibility"])}>
            <option value="private">{t("Private — only me")}</option>
            <option value="squad">{t("My squad")}</option>
            <option value="public">{t("Public")}</option>
          </Select>
        </Field>
      </Card>

      {error ? <Notice>{error}</Notice> : null}
      {building ? <Notice tone="info">{t("Building your roadmap… this can take up to a minute.")}</Notice> : null}

      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={busy}>
          {building ? t("Building your roadmap…") : pending ? t("Saving…") : dreamId ? t("Save changes") : t("Save and build my roadmap")}
        </Button>
        <Button variant="ghost" onClick={() => router.back()} disabled={busy}>
          {t("Cancel")}
        </Button>
      </div>
    </form>
  );
}
