"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setSeasonMembership } from "@/app/(app)/community/season-actions";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";

export function SeasonJoin({ id, joined }: { id: string; joined: boolean }) {
  const router = useRouter();
  const t = useT();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      <Button
        variant={joined ? "ghost" : "primary"}
        size="sm"
        disabled={pending}
        data-season={joined ? "leave" : "join"}
        onClick={() =>
          start(async () => {
            setError(null);
            const result = await setSeasonMembership(id, !joined);
            if (!result.ok) return setError(result.error);
            router.refresh();
          })
        }
      >
        {joined ? t("Leave this mission") : t("Count me in")}
      </Button>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
