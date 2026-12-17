"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input, Notice } from "@/components/ui/field";
import { useT } from "@/lib/i18n/client";
import { deleteAccount } from "./actions";

export function DeleteAccount() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <div>
      <p className="text-sm text-ink-muted">
        {t("This permanently deletes your profile, challenges, proof files, dreams, coach conversations, posts, comments and messages, and disconnects your apps. If you lead a squad, it passes to its longest-standing member. It cannot be undone.")}
      </p>
      {!open ? (
        <Button
          variant="danger"
          size="sm"
          className="mt-4"
          onClick={() => setOpen(true)}
        >
          {t("Delete my account…")}
        </Button>
      ) : (
        <form
          className="mt-4 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              setError(null);
              const result = await deleteAccount(text);
              if (!result.ok)
                return setError(
                  result.error ??
                    t("Your account could not be deleted. Try again."),
                );
              // A full page load, so nothing from the deleted account stays on screen.
              // eslint-disable-next-line @next/next/no-location-assign-relative-destination
              window.location.assign("/?deleted=1");
            });
          }}
        >
          <label htmlFor="delete-confirm" className="block text-sm text-ink">
            {t("Type DELETE to confirm")}
          </label>
          <Input
            id="delete-confirm"
            autoComplete="off"
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="max-w-xs"
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              variant="danger"
              size="sm"
              disabled={pending || !["DELETE", t("DELETE")].includes(text.trim().toUpperCase())}
            >
              {pending ? t("Deleting…") : t("Delete everything")}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={pending}
              onClick={() => {
                setOpen(false);
                setText("");
                setError(null);
              }}
            >
              {t("Cancel")}
            </Button>
          </div>
          {error ? <Notice>{error}</Notice> : null}
        </form>
      )}
    </div>
  );
}
