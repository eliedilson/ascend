"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input, Notice, Select, Textarea } from "@/components/ui/field";
import { DREAM_CATEGORIES, DREAM_CATEGORY_LABELS, dreamFormSchema, type DreamCategory } from "@/lib/dreams";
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
    if (bad) return setErrors({ [bad[0]]: "Enter a number." });
    const parsed = dreamFormSchema.safeParse({ ...v, ...numbers, target_date: v.target_date || null });
    if (!parsed.success) {
      const next: typeof errors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof DreamFormValues;
        next[key] ??= issue.message;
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
        <CardHeader eyebrow="The dream" title="What do you want to make real?" />
        <div className="space-y-4">
          <Field label="Name your dream" htmlFor="title" error={errors.title}>
            <Input id="title" maxLength={120} placeholder="e.g. Buy my first home" value={v.title} onChange={(e) => set("title", e.target.value)} />
          </Field>
          <Field label="Why it matters and what it looks like" htmlFor="description" error={errors.description} hint="The more specific you are, the better the roadmap.">
            <Textarea id="description" maxLength={2000} value={v.description} onChange={(e) => set("description", e.target.value)} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Kind of dream" htmlFor="category" error={errors.category}>
              <Select id="category" value={v.category} onChange={(e) => set("category", e.target.value as DreamCategory)}>
                {DREAM_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {DREAM_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Target date" htmlFor="target_date" error={errors.target_date} hint="Optional.">
              <Input id="target_date" type="date" value={v.target_date} onChange={(e) => set("target_date", e.target.value)} />
            </Field>
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader eyebrow="Private" title="The money side" />
        <p className="-mt-2 mb-4 text-sm text-ink-muted">
          Optional, and only ever visible to you. These numbers are never shown to your squad, whatever the sharing setting below.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Estimated cost" htmlFor="estimated_cost" error={errors.estimated_cost} hint="Leave empty if you don’t know yet.">
            <Input id="estimated_cost" inputMode="decimal" value={v.estimated_cost} onChange={(e) => set("estimated_cost", e.target.value)} />
          </Field>
          <Field label="Currency" htmlFor="currency" error={errors.currency} hint="Three letters, e.g. USD, EUR, ZMW.">
            <Input id="currency" maxLength={3} className="uppercase" value={v.currency} onChange={(e) => set("currency", e.target.value.toUpperCase())} />
          </Field>
          <Field label="Already saved" htmlFor="saved_amount" error={errors.saved_amount}>
            <Input id="saved_amount" inputMode="decimal" value={v.saved_amount} onChange={(e) => set("saved_amount", e.target.value)} />
          </Field>
          <Field label="What you can set aside each month" htmlFor="monthly_saving" error={errors.monthly_saving}>
            <Input id="monthly_saving" inputMode="decimal" value={v.monthly_saving} onChange={(e) => set("monthly_saving", e.target.value)} />
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader eyebrow="Sharing" title="Who can see this dream" />
        <Field label="Visibility" htmlFor="visibility" hint="Squad mates see the title and progress only. Costs, savings and the roadmap stay private.">
          <Select id="visibility" value={v.visibility} onChange={(e) => set("visibility", e.target.value as DreamFormValues["visibility"])}>
            <option value="private">Private — only me</option>
            <option value="squad">My squad</option>
            <option value="public">Public</option>
          </Select>
        </Field>
      </Card>

      {error ? <Notice>{error}</Notice> : null}
      {building ? <Notice tone="info">Building your roadmap… this can take up to a minute.</Notice> : null}

      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={busy}>
          {building ? "Building your roadmap…" : pending ? "Saving…" : dreamId ? "Save changes" : "Save and build my roadmap"}
        </Button>
        <Button variant="ghost" onClick={() => router.back()} disabled={busy}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
