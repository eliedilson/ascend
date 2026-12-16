"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Notice, Textarea } from "@/components/ui/field";
import { useT } from "@/lib/i18n/client";
import { createSquad, joinSquad } from "./actions";

export function NoSquad() {
  const t = useT();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<{ form: "create" | "join"; text: string } | null>(null);
  const [pending, start] = useTransition();

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <h2 className="text-base font-semibold text-ink">{t("Start a squad")}</h2>
        <p className="mt-1.5 text-sm text-ink-muted">{t("A private group of 3 to 15 friends. You’ll get an invite link to share.")}</p>
        <form
          className="mt-5 space-y-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            start(async () => {
              const result = await createSquad({ name, description });
              if (!result.ok) setError({ form: "create", text: result.error });
            });
          }}
        >
          <Field label={t("Squad name")} htmlFor="squad-name">
            <Input id="squad-name" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="ASCEND FOUNDERS" />
          </Field>
          <Field label={t("What you’re building together (optional)")} htmlFor="squad-description">
            <Textarea id="squad-description" rows={2} maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          {error?.form === "create" ? <Notice>{error.text}</Notice> : null}
          <Button type="submit" disabled={pending}>
            {pending ? t("Creating…") : t("Create squad")}
          </Button>
        </form>
      </Card>

      <Card>
        <h2 className="text-base font-semibold text-ink">{t("Join with an invite")}</h2>
        <p className="mt-1.5 text-sm text-ink-muted">{t("Paste the invite link or code a friend sent you.")}</p>
        <form
          className="mt-5 space-y-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            start(async () => {
              const result = await joinSquad(code);
              if (!result.ok) setError({ form: "join", text: result.error });
            });
          }}
        >
          <Field label={t("Invite link or code")} htmlFor="invite-code">
            <Input id="invite-code" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" />
          </Field>
          {error?.form === "join" ? <Notice>{error.text}</Notice> : null}
          <Button type="submit" variant="secondary" disabled={pending}>
            {pending ? t("Joining…") : t("Join squad")}
          </Button>
        </form>
      </Card>
    </div>
  );
}
