"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Notice } from "@/components/ui/field";
import { useT } from "@/lib/i18n/client";
import { acceptInvite, declineInvite } from "./actions";

export function AcceptInvite({ code, by, token, askName, name, label, note }: { code?: string; by?: string; token?: string; askName: boolean; name: string; label: string; note: string | null }) {
  const t = useT();
  const [value, setValue] = useState(name);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const take = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (askName && value.trim().length < 2) return setError(t("Write a name of 2 to 40 characters."));
    start(async () => {
      const result = await acceptInvite({ code, by, token, name: askName ? value : undefined });
      if (result && !result.ok) setError(result.error);
    });
  };

  return (
    <form onSubmit={take} noValidate className="space-y-4" data-accept-invite>
      {askName ? (
        <Field label={t("What should they call you?")} htmlFor="invite-name" hint={t("That is all we need for now. You can answer a few questions about your goals later, if you want a plan of your own.")}>
          <Input id="invite-name" autoComplete="name" maxLength={40} value={value} onChange={(e) => setValue(e.target.value)} />
        </Field>
      ) : null}
      {note ? <p className="text-sm text-ink-muted">{note}</p> : null}
      {error ? <Notice>{error}</Notice> : null}
      <Button type="submit" disabled={pending} className="w-full justify-center" data-invite-accept>
        {pending ? t("Joining…") : label}
      </Button>
      <button type="button" disabled={pending} onClick={() => start(() => declineInvite())} className="block w-full text-center text-sm text-ink-muted hover:text-ink" data-invite-decline>
        {t("Not now")}
      </button>
    </form>
  );
}
