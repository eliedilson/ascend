"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Notice, Textarea } from "@/components/ui/field";
import { saveProgramme, saveProgrammeStep } from "./actions";

type Message = { ok: boolean; text: string } | null;
type Result = { ok: true } | { ok: false; error: string };

/** Runs a save, keeps the button busy while it runs, and holds what came back. */
function useSave(saved: string) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<Message>(null);
  const run = (save: () => Promise<Result>) =>
    start(async () => {
      setMessage(null);
      const result = await save();
      if (!result.ok) return setMessage({ ok: false, text: result.error });
      setMessage({ ok: true, text: saved });
      router.refresh();
    });
  return { pending, message, run };
}

const text = (data: FormData, key: string) => String(data.get(key) ?? "");
const check = "size-4 shrink-0 accent-[var(--primary)]";

export type ProgrammeFields = { id: string; title: string; summary: string; outcome: string; active: boolean; premium: boolean };

export function ProgrammeForm({ programme }: { programme: ProgrammeFields }) {
  const { pending, message, run } = useSave("Programme saved.");
  const id = `programme-${programme.id}`;
  return (
    <form
      className="grid gap-4"
      data-admin-programme-form={programme.id}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        run(() =>
          saveProgramme({
            id: programme.id,
            title: text(data, "title"),
            summary: text(data, "summary"),
            outcome: text(data, "outcome"),
            active: data.get("active") === "on",
            premium: data.get("premium") === "on",
          }),
        );
      }}
    >
      <Field label="Title" htmlFor={`${id}-title`}>
        <Input id={`${id}-title`} name="title" defaultValue={programme.title} minLength={3} maxLength={80} required />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Summary" htmlFor={`${id}-summary`} hint="What the 30 days are, in a sentence or two.">
          <Textarea id={`${id}-summary`} name="summary" defaultValue={programme.summary} minLength={10} maxLength={300} required className="min-h-24" />
        </Field>
        <Field label="Outcome" htmlFor={`${id}-outcome`} hint="What someone has at the end.">
          <Textarea id={`${id}-outcome`} name="outcome" defaultValue={programme.outcome} minLength={10} maxLength={300} required className="min-h-24" />
        </Field>
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        <label className="flex min-h-11 items-center gap-2.5 text-sm text-ink">
          <input type="checkbox" name="active" defaultChecked={programme.active} className={check} />
          Active: people can start it
        </label>
        <label className="flex min-h-11 items-center gap-2.5 text-sm text-ink">
          <input type="checkbox" name="premium" defaultChecked={programme.premium} className={check} />
          Premium only
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save programme"}
        </Button>
        {message ? <Notice tone={message.ok ? "success" : "error"}>{message.text}</Notice> : null}
      </div>
    </form>
  );
}

export type StepFields = { id: string; title: string; description: string; target: number; unit: string; days: number };

export function StepForm({ step }: { step: StepFields }) {
  const { pending, message, run } = useSave("Step saved.");
  const id = `step-${step.id}`;
  return (
    <form
      className="grid gap-3 rounded-[10px] bg-surface-2/60 p-3.5 sm:grid-cols-6"
      data-admin-step={step.id}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        run(() =>
          saveProgrammeStep({
            id: step.id,
            title: text(data, "title"),
            description: text(data, "description"),
            target: Number(text(data, "target") || NaN),
            unit: text(data, "unit"),
            days: Number(text(data, "days") || NaN),
          }),
        );
      }}
    >
      <div className="sm:col-span-6">
        <Field label="Title" htmlFor={`${id}-title`}>
          <Input id={`${id}-title`} name="title" defaultValue={step.title} minLength={3} maxLength={120} required className="bg-surface" />
        </Field>
      </div>
      <div className="sm:col-span-6">
        <Field label="Description" htmlFor={`${id}-description`}>
          <Textarea id={`${id}-description`} name="description" defaultValue={step.description} maxLength={600} className="min-h-20 bg-surface" />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Target" htmlFor={`${id}-target`}>
          <Input id={`${id}-target`} name="target" type="number" inputMode="decimal" min={0.01} step="any" defaultValue={step.target} required className="bg-surface" />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Unit" htmlFor={`${id}-unit`}>
          <Input id={`${id}-unit`} name="unit" defaultValue={step.unit} maxLength={40} required className="bg-surface" />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Days" htmlFor={`${id}-days`}>
          <Input id={`${id}-days`} name="days" type="number" inputMode="numeric" min={1} max={60} step={1} defaultValue={step.days} required className="bg-surface" />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-6">
        <Button type="submit" variant="secondary" size="sm" disabled={pending}>
          {pending ? "Saving…" : "Save step"}
        </Button>
        {message ? <Notice tone={message.ok ? "success" : "error"}>{message.text}</Notice> : null}
      </div>
    </form>
  );
}
