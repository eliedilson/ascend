"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Notice, Textarea } from "@/components/ui/field";
import { savePremiumConfig } from "../actions";

/** Subscriptions on or off, how members pay, and the WhatsApp number they may write to. */
export function PremiumSettingsForm({ enabled, instructions, whatsapp }: { enabled: boolean; instructions: string; whatsapp: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [on, setOn] = useState(enabled);
  const [text, setText] = useState(instructions);
  const [number, setNumber] = useState(whatsapp);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const save = () =>
    start(async () => {
      setError(null);
      setSaved(null);
      const result = await savePremiumConfig({ enabled: on, instructions: text, whatsapp: number });
      if (!result.ok) return setError(result.error);
      setSaved(on ? "Saved. Subscriptions are on." : "Saved. Subscriptions are off: nothing is locked for anyone.");
      router.refresh();
    });

  return (
    <form
      className="space-y-4"
      data-premium-settings=""
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      {error ? (
        <div data-settings-error="">
          <Notice>{error}</Notice>
        </div>
      ) : null}
      {saved ? (
        <div data-settings-saved="">
          <Notice tone="success">{saved}</Notice>
        </div>
      ) : null}

      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="enabled" checked={on} onChange={(e) => setOn(e.target.checked)} disabled={pending} className="mt-0.5 size-4 accent-[var(--primary)]" />
        <span>
          <span className="block font-medium text-ink">Subscriptions are on</span>
          <span className="block text-ink-muted">
            While off, nothing is locked for anyone. While on, members without premium get the smaller allowances and can send receipts. Switching on needs at least one active plan and the instructions below. It takes effect
            when you save.
          </span>
        </span>
      </label>

      <Field label="How to pay" htmlFor="premium-instructions" hint={`Shown to members as plain text, line breaks kept. Bank, IBAN, mobile money… ${text.length}/3000`}>
        <Textarea id="premium-instructions" name="instructions" value={text} onChange={(e) => setText(e.target.value)} maxLength={3000} disabled={pending} className="min-h-36!" />
      </Field>

      <div className="max-w-xs">
        <Field label="WhatsApp number for members (optional)" htmlFor="premium-whatsapp" hint="With the country code, digits only, e.g. 351912345678. Members see a button to write to it after sending a receipt.">
          <Input id="premium-whatsapp" name="whatsapp" value={number} onChange={(e) => setNumber(e.target.value)} maxLength={30} inputMode="tel" disabled={pending} className="tabular-nums" />
        </Field>
      </div>

      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save settings"}
      </Button>
    </form>
  );
}
