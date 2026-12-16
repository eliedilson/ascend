"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";
import { setTemplateScope } from "@/app/(app)/community/actions";
import { publishTemplate, unpublishTemplate } from "../actions";

/** Lets the owner share this challenge as a template in their squad's library, and take it down again. */
export function PublishControl({ id, published }: { id: string; published: { id: string; uses: number; share_scope: "squad" | "public" } | null }) {
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (action: () => Promise<{ ok: true } | { ok: false; error: string }>) =>
    start(async () => {
      setError(null);
      const result = await action();
      if (!result.ok) setError(result.error);
    });

  return (
    <div>
      {published ? (
        <>
          <p className="text-sm text-ink-muted">
            {published.share_scope === "public" ? t("Shared with every ASCEND member and your squad") : t("Published in your squad’s library")} ·{" "}
            {t.n(published.uses, "used by {n} person.", "used by {n} people.", { n: String(published.uses) })} {t("Taking it down doesn’t affect anyone who already started it.")}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" disabled={pending} onClick={() => run(() => setTemplateScope(published.id, published.share_scope === "public" ? "squad" : "public"))}>
              {published.share_scope === "public" ? t("Share with my squad only") : t("Share with everyone")}
            </Button>
            <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(() => unpublishTemplate(published.id, id))}>
              {t("Take it down")}
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="text-sm text-ink-muted">
            {t("Share this challenge as a template your squad mates can start themselves. They get the title, description, target and length — never your progress, proof or notes.")}
          </p>
          <Button variant="secondary" size="sm" className="mt-3" disabled={pending} onClick={() => run(() => publishTemplate(id))}>
            {pending ? t("Publishing…") : t("Publish to the squad library")}
          </Button>
        </>
      )}
      {error ? (
        <p className="mt-2 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
