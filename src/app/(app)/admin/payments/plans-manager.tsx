"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Notice } from "@/components/ui/field";
import type { AdminPlan } from "@/lib/admin-data";
import { formatMoney } from "@/lib/premium-limits";
import { savePlan } from "../actions";

type Draft = { id: string | null; name: string; months: string; price: string; currency: string; sort: string; active: boolean };
const blank = (currency: string): Draft => ({ id: null, name: "", months: "1", price: "", currency, sort: "0", active: true });

/** The plans members choose from: add, edit, and take out of use. A plan is never deleted, so old payments keep their meaning. */
export function PlansManager({ plans }: { plans: AdminPlan[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [draft, setDraft] = useState<Draft>(() => blank(plans[0]?.currency ?? ""));
  const [error, setError] = useState<string | null>(null);

  const send = (plan: Draft, fromForm: boolean) =>
    start(async () => {
      setError(null);
      const result = await savePlan({ id: plan.id, name: plan.name, months: Number(plan.months), price: Number(plan.price.replace(",", ".")), currency: plan.currency, active: plan.active, sort: Number(plan.sort) || 0 });
      if (!result.ok) return setError(result.error);
      if (fromForm) setDraft(blank(plan.currency));
      router.refresh();
    });
  const asDraft = (p: AdminPlan): Draft => ({ id: p.id, name: p.name, months: String(p.months), price: String(p.price), currency: p.currency, sort: String(p.sort), active: p.active });
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  return (
    <div className="space-y-4">
      {error ? (
        <div data-plan-error="">
          <Notice>{error}</Notice>
        </div>
      ) : null}
      {plans.length ? (
        <ul className="divide-y divide-line">
          {plans.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5 text-sm" data-plan={p.id} data-active={p.active ? "true" : "false"}>
              <span className="min-w-0">
                <span className="block break-words font-medium text-ink">
                  {p.name}
                  {p.active ? null : <span className="ml-2 rounded-[8px] bg-surface-3 px-2 py-0.5 text-xs font-medium text-ink-muted">Not offered</span>}
                </span>
                <span className="block tabular-nums text-ink-muted">
                  {p.months} {p.months === 1 ? "month" : "months"} · {formatMoney(p.price, p.currency, "en-GB")}
                </span>
              </span>
              <span className="flex gap-1.5">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={pending}
                  data-plan-edit=""
                  onClick={() => {
                    setError(null);
                    setDraft(asDraft(p));
                  }}
                >
                  Edit
                </Button>
                <Button variant="ghost" size="sm" disabled={pending} data-plan-toggle="" onClick={() => send({ ...asDraft(p), active: !p.active }, false)}>
                  {p.active ? "Deactivate" : "Offer again"}
                </Button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-muted">No plans yet. Add one before switching subscriptions on.</p>
      )}

      <form
        className="space-y-3 rounded-[10px] bg-surface-2/60 p-4"
        data-plan-form=""
        onSubmit={(e) => {
          e.preventDefault();
          send(draft, true);
        }}
      >
        <p className="text-sm font-medium text-ink">{draft.id ? "Edit the plan" : "Add a plan"}</p>
        <Field label="Name" htmlFor="plan-name" hint="As members see it, e.g. Three months.">
          <Input id="plan-name" name="name" value={draft.name} onChange={(e) => set({ name: e.target.value })} maxLength={60} required disabled={pending} />
        </Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Months" htmlFor="plan-months">
            <Input id="plan-months" name="months" type="number" inputMode="numeric" min={1} max={36} step={1} value={draft.months} onChange={(e) => set({ months: e.target.value })} required disabled={pending} className="tabular-nums" />
          </Field>
          <Field label="Price" htmlFor="plan-price">
            <Input id="plan-price" name="price" inputMode="decimal" value={draft.price} onChange={(e) => set({ price: e.target.value })} required disabled={pending} className="tabular-nums" />
          </Field>
          <Field label="Currency" htmlFor="plan-currency">
            <Input id="plan-currency" name="currency" value={draft.currency} onChange={(e) => set({ currency: e.target.value.toUpperCase() })} maxLength={3} placeholder="EUR" required disabled={pending} />
          </Field>
        </div>
        <div className="max-w-28">
          <Field label="Order" htmlFor="plan-sort" hint="Lower comes first.">
            <Input id="plan-sort" name="sort" type="number" inputMode="numeric" min={-1000} max={1000} step={1} value={draft.sort} onChange={(e) => set({ sort: e.target.value })} disabled={pending} className="tabular-nums" />
          </Field>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm" disabled={pending}>
            {pending ? "Saving…" : draft.id ? "Save plan" : "Add plan"}
          </Button>
          {draft.id ? (
            <Button variant="ghost" size="sm" disabled={pending} onClick={() => setDraft(blank(draft.currency))}>
              Cancel
            </Button>
          ) : null}
        </div>
      </form>
    </div>
  );
}
