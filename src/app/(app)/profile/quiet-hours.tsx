"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { setQuietHours } from "@/app/(app)/rhythm/actions";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";

const HOURS = Array.from({ length: 24 }, (_, h) => h);
const label = (h: number) => `${String(h).padStart(2, "0")}:00`;
const selectClass =
  "h-10 rounded-[10px] border border-line bg-canvas px-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

/** Hours in which ASCEND sends no push and no email. They wait and go out afterwards. */
export function QuietHours({ start, end, timezone }: { start: number | null; end: number | null; timezone: string }) {
  const router = useRouter();
  const t = useT();
  const [on, setOn] = useState(start !== null && end !== null);
  const [from, setFrom] = useState(start ?? 22);
  const [to, setTo] = useState(end ?? 7);
  const [zone, setZone] = useState(timezone);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, begin] = useTransition();

  // The device knows the person's time zone; use it unless one was already saved with quiet hours.
  useEffect(() => {
    if (start !== null) return;
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!detected || detected === zone) return;
    const timer = setTimeout(() => setZone(detected), 0);
    return () => clearTimeout(timer);
  }, [start, zone]);

  const save = () =>
    begin(async () => {
      setMessage(null);
      const result = await setQuietHours({ start: on ? from : null, end: on ? to : null, timezone: zone });
      if (!result.ok) return setMessage({ ok: false, text: result.error });
      setMessage({ ok: true, text: on ? t("Saved. Nothing is sent between {from} and {to}.", { from: label(from), to: label(to) }) : t("Saved. Quiet hours are off.") });
      router.refresh();
    });

  return (
    <div data-quiet>
      <label className="flex items-center gap-3 text-sm text-ink">
        <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} className="size-4 accent-[var(--primary)]" id="quiet-on" />
        {t("Keep quiet hours")}
      </label>
      {on ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-ink-muted">
          <label htmlFor="quiet-from">{t("From")}</label>
          <select id="quiet-from" value={from} onChange={(e) => setFrom(Number(e.target.value))} className={selectClass}>
            {HOURS.map((h) => (
              <option key={h} value={h}>
                {label(h)}
              </option>
            ))}
          </select>
          <label htmlFor="quiet-to">{t("to")}</label>
          <select id="quiet-to" value={to} onChange={(e) => setTo(Number(e.target.value))} className={selectClass}>
            {HOURS.map((h) => (
              <option key={h} value={h}>
                {label(h)}
              </option>
            ))}
          </select>
          <span className="tabular-nums text-xs text-ink-faint" data-quiet-zone>
            {zone}
          </span>
        </div>
      ) : null}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button variant="secondary" size="sm" disabled={pending} onClick={save} data-quiet-save>
          {t("Save quiet hours")}
        </Button>
        {message ? (
          <p role={message.ok ? "status" : "alert"} className={message.ok ? "text-sm text-ink-muted" : "text-sm text-danger"}>
            {message.text}
          </p>
        ) : null}
      </div>
    </div>
  );
}
