"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/field";
import { useT } from "@/lib/i18n/client";
import { deleteDream, setDreamArchived } from "../actions";

export function DreamControls({ dreamId, archived }: { dreamId: string; archived: boolean }) {
  const router = useRouter();
  const t = useT();
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <div>
      {error ? (
        <div className="mb-3">
          <Notice>{error}</Notice>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="secondary"
          size="sm"
          disabled={pending}
          onClick={() =>
            start(async () => {
              setError(null);
              const result = await setDreamArchived(dreamId, !archived);
              if (!result.ok) setError(result.error);
            })
          }
        >
          {archived ? t("Bring back") : t("Archive")}
        </Button>
        {confirm ? (
          <>
            <span className="text-sm text-ink-muted">{t("Delete this dream and its roadmap? Linked challenges are kept.")}</span>
            <Button
              variant="danger"
              size="sm"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  setError(null);
                  const result = await deleteDream(dreamId);
                  if (!result.ok) return setError(result.error);
                  router.push("/dreams");
                })
              }
            >
              {pending ? t("Deleting…") : t("Yes, delete")}
            </Button>
            <Button variant="ghost" size="sm" disabled={pending} onClick={() => setConfirm(false)}>
              {t("Keep it")}
            </Button>
          </>
        ) : (
          <Button variant="ghost" size="sm" disabled={pending} onClick={() => setConfirm(true)}>
            {t("Delete dream")}
          </Button>
        )}
      </div>
    </div>
  );
}
