"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/field";
import { useT } from "@/lib/i18n/client";
import { joinSquad } from "../../actions";

export function JoinButton({ code }: { code: string }) {
  const router = useRouter();
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="mt-5 space-y-3">
      {error ? <Notice>{error}</Notice> : null}
      <Button
        disabled={pending}
        onClick={() =>
          start(async () => {
            const result = await joinSquad(code);
            if (!result.ok) return setError(result.error);
            router.push("/squad");
          })
        }
      >
        {pending ? t("Joining…") : t("Join squad")}
      </Button>
    </div>
  );
}
