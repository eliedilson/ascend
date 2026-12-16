"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Notice, Select, Textarea } from "@/components/ui/field";
import { PILLARS, PILLAR_META, isPillar } from "@/lib/pillars";
import { createSeason, removeSeason } from "./actions";

export function SeasonForm({ today, defaultEnd }: { today: string; defaultEnd: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [form, setForm] = useState({ title: "", description: "", pillar: "", starts_on: today, ends_on: defaultEnd, target: "100" });
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));

  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      data-season-form
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          setMessage(null);
          const result = await createSeason({ ...form, pillar: isPillar(form.pillar) ? form.pillar : null, target: Number(form.target) });
          if (!result.ok) return setMessage({ ok: false, text: result.error });
          setMessage({ ok: true, text: "Season created. Members will see it in the Community." });
          setForm((f) => ({ ...f, title: "", description: "" }));
          router.refresh();
        });
      }}
    >
      <div className="sm:col-span-2">
        <Field label="Title" htmlFor="season-title-input">
          <Input id="season-title-input" value={form.title} onChange={set("title")} maxLength={80} required placeholder="e.g. A thousand verified steps" />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="What it is about" htmlFor="season-description" hint="Shown to everyone. Keep it about effort, never money.">
          <Textarea id="season-description" value={form.description} onChange={set("description")} maxLength={400} className="min-h-20" />
        </Field>
      </div>
      <Field label="Starts" htmlFor="season-start">
        <Input id="season-start" type="date" value={form.starts_on} onChange={set("starts_on")} required />
      </Field>
      <Field label="Ends" htmlFor="season-end" hint="One week to four months.">
        <Input id="season-end" type="date" value={form.ends_on} onChange={set("ends_on")} required />
      </Field>
      <Field label="Counts challenges in" htmlFor="season-pillar">
        <Select id="season-pillar" value={form.pillar} onChange={set("pillar")}>
          <option value="">Any pillar</option>
          {PILLARS.map((p) => (
            <option key={p} value={p}>
              {PILLAR_META[p].label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Shared target" htmlFor="season-target" hint="Verified challenges, from everyone who joins.">
        <Input id="season-target" type="number" min={5} max={100000} value={form.target} onChange={set("target")} required />
      </Field>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Creating…" : "Create season"}
        </Button>
        {message ? <Notice tone={message.ok ? "success" : "error"}>{message.text}</Notice> : null}
      </div>
    </form>
  );
}

export function RemoveSeason({ id, hasMembers }: { id: string; hasMembers: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <Button
        variant="ghost"
        size="sm"
        disabled={pending}
        data-season-remove
        onClick={() =>
          start(async () => {
            setError(null);
            const result = await removeSeason(id);
            if (!result.ok) return setError(result.error);
            router.refresh();
          })
        }
      >
        {hasMembers ? "End today" : "Delete"}
      </Button>
      {error ? (
        <span role="alert" className="max-w-56 text-right text-xs text-danger">
          {error}
        </span>
      ) : null}
    </span>
  );
}
