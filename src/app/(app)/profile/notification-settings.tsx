"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { NOTIFICATION_META, type NotificationPref } from "@/lib/coach";
import { useT } from "@/lib/i18n/client";
import { saveNotificationPrefs } from "../notifications/actions";

export function NotificationSettings({ initial }: { initial: NotificationPref[] }) {
  const t = useT();
  const [prefs, setPrefs] = useState(initial);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const toggle = (type: NotificationPref["type"], key: "in_app" | "email" | "push") => {
    setMessage(null);
    setPrefs((list) => list.map((p) => (p.type === type ? { ...p, [key]: !p[key] } : p)));
  };

  return (
    <div>
      <div role="table" aria-label={t("Notification settings")} className="text-sm">
        <div role="row" className="flex items-center gap-3 border-b border-line pb-2 text-xs uppercase tracking-wide text-ink-faint">
          <span role="columnheader" className="flex-1">
            {t("Notify me about")}
          </span>
          <span role="columnheader" className="w-11 text-center sm:w-14">
            {t("In app")}
          </span>
          <span role="columnheader" className="w-11 text-center sm:w-14">
            {t("Email")}
          </span>
          <span role="columnheader" className="w-11 text-center sm:w-14">
            {t("Push")}
          </span>
        </div>
        {prefs.map((p) => {
          const meta = NOTIFICATION_META[p.type];
          return (
            <div role="row" key={p.type} className="flex items-center gap-3 border-b border-line py-3 last:border-b-0">
              <div role="cell" className="min-w-0 flex-1">
                <p className="font-medium text-ink">{t(meta.label)}</p>
                <p className="text-ink-faint">{t(meta.hint)}</p>
              </div>
              {(["in_app", "email", "push"] as const).map((key) => (
                <div role="cell" key={key} className="grid w-11 place-items-center sm:w-14">
                  <input
                    type="checkbox"
                    checked={p[key]}
                    onChange={() => toggle(p.type, key)}
                    aria-label={`${t(meta.label)}: ${key === "in_app" ? t("in app") : key === "email" ? t("email") : t("push")}`}
                    className="h-5 w-5 cursor-pointer accent-[var(--primary)]"
                  />
                </div>
              ))}
            </div>
          );
        })}
      </div>
      <div className="mt-4 flex items-center gap-3">
        <Button
          variant="secondary"
          size="sm"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const result = await saveNotificationPrefs(prefs);
              setMessage(result.ok ? { ok: true, text: t("Saved.") } : { ok: false, text: result.error });
            })
          }
        >
          {pending ? t("Saving…") : t("Save notification settings")}
        </Button>
        {message ? (
          <p role={message.ok ? "status" : "alert"} className={`text-sm ${message.ok ? "text-success" : "text-danger"}`}>
            {message.text}
          </p>
        ) : null}
      </div>
    </div>
  );
}
