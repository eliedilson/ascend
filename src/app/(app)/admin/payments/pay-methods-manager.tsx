"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Notice, Select } from "@/components/ui/field";
import { PAY_KINDS, PAY_KIND_LABELS, PAY_NUMBER_LABELS, formatPayNumber, type PayKind, type PayMethod } from "@/lib/premium-limits";
import { deletePayMethod, savePayMethod } from "../actions";

type Draft = { id: string | null; kind: PayKind; label: string; holder: string; number: string; note: string; sort: string; active: boolean };
const blank = (holder = ""): Draft => ({ id: null, kind: "multicaixa_express", label: "", holder, number: "", note: "", sort: "0", active: true });

/** The ways to pay members are shown: Multicaixa Express, a bank transfer, mobile money. Each has its own number to copy. */
export function PayMethodsManager({ methods, ready }: { methods: PayMethod[]; ready: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [draft, setDraft] = useState<Draft>(() => blank(methods[0]?.holder));
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const asDraft = (m: PayMethod): Draft => ({ id: m.id, kind: m.kind, label: m.label ?? "", holder: m.holder, number: m.number, note: m.note ?? "", sort: String(m.sort), active: m.active });

  const send = (m: Draft, fromForm: boolean) =>
    start(async () => {
      setError(null);
      const result = await savePayMethod({ id: m.id, kind: m.kind, label: m.label, holder: m.holder, number: m.number, note: m.note, active: m.active, sort: Number(m.sort) || 0 });
      if (!result.ok) return setError(result.error);
      if (fromForm) setDraft(blank(m.holder));
      router.refresh();
    });

  if (!ready) return <Notice>Ways to pay need their database file: run 20270123000001_angola_fit.sql in Supabase.</Notice>;

  return (
    <div className="space-y-4">
      {error ? (
        <div data-pay-method-error="">
          <Notice>{error}</Notice>
        </div>
      ) : null}
      {methods.length ? (
        <ul className="divide-y divide-line">
          {methods.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5 text-sm" data-admin-pay-method={m.id} data-active={m.active ? "true" : "false"}>
              <span className="min-w-0">
                <span className="block break-words font-medium text-ink">
                  {m.kind === "other" ? m.label : PAY_KIND_LABELS[m.kind]}
                  {m.kind !== "other" && m.label ? ` · ${m.label}` : ""}
                  {m.active ? null : <span className="ml-2 rounded-[8px] bg-surface-3 px-2 py-0.5 text-xs font-medium text-ink-muted">Not shown</span>}
                </span>
                <span className="block break-all font-mono tabular-nums text-ink-muted">{formatPayNumber(m.kind, m.number)}</span>
                <span className="block text-ink-muted">{m.holder}</span>
              </span>
              <span className="flex gap-1.5">
                <Button variant="ghost" size="sm" disabled={pending} data-pay-method-edit="" onClick={() => (setError(null), setDraft(asDraft(m)))}>
                  Edit
                </Button>
                <Button variant="ghost" size="sm" disabled={pending} data-pay-method-toggle="" onClick={() => send({ ...asDraft(m), active: !m.active }, false)}>
                  {m.active ? "Hide" : "Show again"}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={pending}
                  data-pay-method-delete=""
                  onClick={() => {
                    if (!window.confirm("Remove this way to pay? Members will no longer see it.")) return;
                    start(async () => {
                      setError(null);
                      const result = await deletePayMethod(m.id);
                      if (!result.ok) return setError(result.error);
                      if (draft.id === m.id) setDraft(blank(m.holder));
                      router.refresh();
                    });
                  }}
                >
                  Remove
                </Button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-muted">None yet. Members then see only the text under “How to pay” in Settings.</p>
      )}

      <form
        className="space-y-3 rounded-[10px] bg-surface-2/60 p-4"
        data-pay-method-form=""
        onSubmit={(e) => {
          e.preventDefault();
          send(draft, true);
        }}
      >
        <p className="text-sm font-medium text-ink">{draft.id ? "Edit the way to pay" : "Add a way to pay"}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Kind" htmlFor="pay-kind">
            <Select id="pay-kind" name="kind" value={draft.kind} onChange={(e) => set({ kind: e.target.value as PayKind })} disabled={pending}>
              {PAY_KINDS.map((k) => (
                <option key={k} value={k}>
                  {PAY_KIND_LABELS[k]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={draft.kind === "bank_transfer" ? "Bank" : draft.kind === "other" ? "Name" : "Name (optional)"} htmlFor="pay-label" hint={draft.kind === "bank_transfer" ? "e.g. BAI, BFA, Atlântico." : draft.kind === "other" ? "As members see it." : undefined}>
            <Input id="pay-label" name="label" value={draft.label} onChange={(e) => set({ label: e.target.value })} maxLength={60} disabled={pending} />
          </Field>
        </div>
        <Field label={PAY_NUMBER_LABELS[draft.kind]} htmlFor="pay-number" hint={draft.kind === "bank_transfer" ? "An Angolan IBAN is AO06 and 21 digits. Spaces are fine." : draft.kind === "other" ? undefined : "9 to 15 digits. Spaces are fine."}>
          <Input id="pay-number" name="number" value={draft.number} onChange={(e) => set({ number: e.target.value })} maxLength={60} required disabled={pending} className="font-mono tabular-nums" />
        </Field>
        <Field label="In the name of" htmlFor="pay-holder" hint="The name the payer sees before confirming.">
          <Input id="pay-holder" name="holder" value={draft.holder} onChange={(e) => set({ holder: e.target.value })} maxLength={80} required disabled={pending} />
        </Field>
        <Field label="Note (optional)" htmlFor="pay-note" hint="Shown to members under the number, as you write it.">
          <Input id="pay-note" name="note" value={draft.note} onChange={(e) => set({ note: e.target.value })} maxLength={200} disabled={pending} />
        </Field>
        <div className="max-w-28">
          <Field label="Order" htmlFor="pay-sort" hint="Lower comes first.">
            <Input id="pay-sort" name="sort" type="number" inputMode="numeric" min={-1000} max={1000} step={1} value={draft.sort} onChange={(e) => set({ sort: e.target.value })} disabled={pending} className="tabular-nums" />
          </Field>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm" disabled={pending}>
            {pending ? "Saving…" : draft.id ? "Save" : "Add"}
          </Button>
          {draft.id ? (
            <Button variant="ghost" size="sm" disabled={pending} onClick={() => setDraft(blank(draft.holder))}>
              Cancel
            </Button>
          ) : null}
        </div>
      </form>
    </div>
  );
}
