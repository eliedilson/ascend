"use client";

import { Check, Copy } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/field";
import { runJobNow, sendTestEmailToMe } from "../actions";

/** A value to paste into another service, with a copy button. */
export function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-2 rounded-[10px] border border-line bg-surface-2 py-1.5 pl-3 pr-1.5">
      <div className="min-w-0 flex-1">
        <p className="text-xs text-ink-faint">{label}</p>
        <p className="truncate font-mono text-[13px] text-ink" title={value}>
          {value}
        </p>
      </div>
      <button
        type="button"
        aria-label={`Copy ${label}`}
        onClick={() => {
          void navigator.clipboard?.writeText(value).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          });
        }}
        className="grid size-9 shrink-0 place-items-center rounded-[8px] text-ink-muted hover:bg-surface-3 hover:text-ink"
      >
        {copied ? <Check size={15} className="text-success" aria-hidden /> : <Copy size={15} aria-hidden />}
      </button>
    </div>
  );
}

function ActionButton({ label, busy, run }: { label: string; busy: string; run: () => Promise<{ ok: true; text: string } | { ok: false; error: string }> }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [note, setNote] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  return (
    <div>
      <Button
        size="sm"
        variant="secondary"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setNote(null);
            const result = await run();
            setNote(result.ok ? { tone: "success", text: result.text } : { tone: "error", text: result.error });
            router.refresh();
          })
        }
      >
        {pending ? busy : label}
      </Button>
      {note ? (
        <div className="mt-3">
          <Notice tone={note.tone}>{note.text}</Notice>
        </div>
      ) : null}
    </div>
  );
}

export function RunJobButton() {
  return (
    <ActionButton
      label="Run the daily job now"
      busy="Running…"
      run={async () => {
        const r = await runJobNow();
        return r.ok ? { ok: true, text: `Done: ${r.summary}.` } : r;
      }}
    />
  );
}

export function TestEmailButton() {
  return (
    <ActionButton
      label="Send me a test email"
      busy="Sending…"
      run={async () => {
        const r = await sendTestEmailToMe();
        return r.ok ? { ok: true, text: r.detail } : r;
      }}
    />
  );
}
