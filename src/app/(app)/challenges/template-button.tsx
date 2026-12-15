"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { useTemplate as addTemplate } from "./actions";

export function TemplateButton({ templateId, title }: { templateId: string; title: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div>
      <Button
        variant="secondary"
        size="sm"
        disabled={pending}
        aria-label={`Use the template “${title}”`}
        onClick={() =>
          start(async () => {
            const result = await addTemplate(templateId);
            if (!result.ok) return setError(result.error);
            router.push(`/challenges/${result.id}`);
          })
        }
      >
        {pending ? "Adding…" : "Use this template"}
      </Button>
      {error ? (
        <p className="mt-1.5 text-xs text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
