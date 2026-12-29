"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { reportPublic } from "@/app/(app)/community/actions";
import { report } from "@/app/(app)/squad/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { useT } from "@/lib/i18n/client";
import { startChallenge, startTemplate, unpublishTemplate, useTemplate as addTemplate } from "./actions";

export function TemplateButton({ templateId, title }: { templateId: string; title: string }) {
  const router = useRouter();
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <Button
        size="sm"
        disabled={pending}
        aria-label={t("Start “{title}” now", { title })}
        onClick={() =>
          start(async () => {
            const result = await startTemplate(templateId);
            if (!result.ok) return setError(result.error);
            router.push(`/challenges/${result.id}`);
          })
        }
        data-template-start
      >
        {pending ? t("Starting…") : t("Start now")}
      </Button>
      <button
        type="button"
        className="text-xs text-ink-muted underline decoration-line-strong underline-offset-4 hover:text-ink disabled:opacity-50"
        disabled={pending}
        aria-label={t("Use the template “{title}”", { title })}
        onClick={() =>
          start(async () => {
            const result = await addTemplate(templateId);
            if (!result.ok) return setError(result.error);
            router.push(`/challenges/${result.id}`);
          })
        }
      >
        {t("Save as a draft")}
      </button>
      </div>
      {error ? (
        <p className="mt-1.5 text-xs text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** On a draft's card: starts it today in one tap, and stays on the list. */
export function StartDraft({ id, title }: { id: string; title: string }) {
  const router = useRouter();
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div>
      <Button
        size="sm"
        disabled={pending}
        aria-label={t("Start “{title}” now", { title })}
        onClick={() =>
          start(async () => {
            const result = await startChallenge(id);
            if (!result.ok) return setError(result.error);
            router.push(`/challenges/${id}`);
          })
        }
        data-draft-start
      >
        {pending ? t("Starting…") : t("Start now")}
      </Button>
      {error ? (
        <p className="mt-1.5 text-xs text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Remove (author or squad admin) and report (everyone else) for a template published in the squad. */
export function TemplateModeration({ templateId, title, canRemove, canReport, reportTo = "squad" }: { templateId: string; title: string; canRemove: boolean; canReport: boolean; reportTo?: "squad" | "admins" }) {
  const t = useT();
  const [mode, setMode] = useState<"idle" | "confirm" | "report">("idle");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap gap-1">
        {canRemove ? (
          mode === "confirm" ? (
            <>
              <Button
                variant="danger"
                size="sm"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    const result = await unpublishTemplate(templateId);
                    if (!result.ok) setNote({ ok: false, text: result.error });
                  })
                }
              >
                {t("Remove from the library")}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setMode("idle")}>
                {t("Cancel")}
              </Button>
            </>
          ) : (
            <Button variant="ghost" size="sm" aria-label={t("Remove the template “{title}”", { title })} onClick={() => setMode("confirm")}>
              {t("Remove")}
            </Button>
          )
        ) : null}
        {canReport && mode !== "confirm" ? (
          <Button variant="ghost" size="sm" aria-label={t("Report the template “{title}”", { title })} aria-expanded={mode === "report"} onClick={() => setMode(mode === "report" ? "idle" : "report")}>
            {t("Report")}
          </Button>
        ) : null}
      </div>
      {mode === "report" ? (
        <form
          className="mt-2 flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const result = reportTo === "admins" ? await reportPublic({ type: "template", id: templateId, reason }) : await report({ target_type: "template", target_id: templateId, reason });
              setNote(result.ok ? { ok: true, text: reportTo === "admins" ? t("Reported to the ASCEND admins.") : t("Reported to your squad admins.") } : { ok: false, text: result.error });
              if (result.ok) {
                setMode("idle");
                setReason("");
              }
            });
          }}
        >
          <label htmlFor={`report-template-${templateId}`} className="sr-only">
            {t("What is wrong with this template?")}
          </label>
          <Input id={`report-template-${templateId}`} className="h-9 min-w-0 flex-1" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("What is wrong with it?")} />
          <Button type="submit" size="sm" variant="secondary" disabled={pending}>
            {t("Send report")}
          </Button>
        </form>
      ) : null}
      {note ? (
        <p className={note.ok ? "mt-1.5 text-xs text-success" : "mt-1.5 text-xs text-danger"} role={note.ok ? "status" : "alert"}>
          {note.text}
        </p>
      ) : null}
    </div>
  );
}
