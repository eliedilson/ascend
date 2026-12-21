"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Notice, Textarea } from "@/components/ui/field";
import type { ReminderWording } from "@/lib/email";
import { resetReminderWording, saveReminderWording } from "../actions";

/** An admin's own wording for the onboarding reminder, in the language being previewed. */
export function EditReminder({ locale, language, current, edited }: { locale: "en" | "pt"; language: string; current: ReminderWording; edited: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(current);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const set = (key: keyof ReminderWording) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const finish = (message: string) => {
    setDone(message);
    setOpen(false);
    router.refresh();
  };
  const save = () =>
    start(async () => {
      setError(null);
      setDone(null);
      const result = await saveReminderWording({ locale, ...form });
      if (!result.ok) return setError(result.error);
      finish("Saved. The preview above shows the new text, and reminders sent from now on use it.");
    });
  const reset = () =>
    start(async () => {
      setError(null);
      setDone(null);
      const result = await resetReminderWording(locale);
      if (!result.ok) return setError(result.error);
      finish("Back to the original text.");
    });

  if (!open) {
    return (
      <div className="mt-4 space-y-3" data-email-edit>
        {done ? (
          <div data-email-saved>
            <Notice tone="success">{done}</Notice>
          </div>
        ) : null}
        {error ? <Notice>{error}</Notice> : null}
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="secondary"
            size="sm"
            data-email-edit-open
            onClick={() => {
              setForm(current);
              setDone(null);
              setError(null);
              setOpen(true);
            }}
          >
            Edit the {language} text
          </Button>
          {edited ? (
            <>
              <Button variant="ghost" size="sm" disabled={pending} onClick={reset} data-email-reset>
                Back to the original text
              </Button>
              <span className="text-sm text-ink-faint" data-email-edited>
                Edited: this is your own text, not the original.
              </span>
            </>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <form
      className="mt-4 space-y-4 rounded-[10px] bg-surface-2/60 p-4"
      data-email-edit
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div>
        <h3 className="text-sm font-medium text-ink">Edit the {language} text</h3>
        <p className="mt-1 text-sm leading-relaxed text-ink-muted">
          Only people whose language is {language} receive this text. Write {"{name}"} where the person’s name should appear. The last line of the email, with the link that stops reminders,
          always stays.
        </p>
      </div>
      <Field label="Subject" htmlFor="email-subject" hint="5 to 120 characters.">
        <Input id="email-subject" value={form.subject} onChange={set("subject")} maxLength={120} required />
      </Field>
      <Field label="Greeting" htmlFor="email-greeting" hint="2 to 80 characters.">
        <Input id="email-greeting" value={form.greeting} onChange={set("greeting")} maxLength={80} required />
      </Field>
      <Field label="Message" htmlFor="email-body" hint={`Leave an empty line between paragraphs. ${form.body.length} of 1200 characters.`}>
        <Textarea id="email-body" value={form.body} onChange={set("body")} maxLength={1200} rows={7} required />
      </Field>
      <Field label="Button" htmlFor="email-button" hint="Opens the onboarding questions. 2 to 40 characters.">
        <Input id="email-button" value={form.button} onChange={set("button")} maxLength={40} required />
      </Field>
      {error ? <Notice>{error}</Notice> : null}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" size="sm" disabled={pending} data-email-save>
          {pending ? "Saving…" : "Save"}
        </Button>
        <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
