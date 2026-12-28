"use client";

import { BellRing } from "lucide-react";
import { useCallback, useEffect, useState, useTransition } from "react";
import { pushState, subscribePush } from "@/app/(app)/profile/push-actions";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";
import { deviceLabel, keyBytes, pushChoice, pushSupported, rememberPushChoice } from "@/lib/push-client";

/**
 * Notifications are on unless the person says otherwise. Where this device already allows
 * them, push is switched on quietly. Where the browser still has to ask, one card asks
 * once, because a browser only shows its question after a tap. "Not now" and turning push
 * off in Profile are both remembered, and nothing is asked again.
 */
export function PushPrompt({ vapidKey }: { vapidKey: string }) {
  const t = useT();
  const [state, setState] = useState<"hidden" | "ask" | "on" | "blocked">("hidden");
  const [pending, start] = useTransition();

  const subscribe = useCallback(async () => {
    const registration = await navigator.serviceWorker.ready;
    const sub = (await registration.pushManager.getSubscription()) ?? (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(vapidKey) }));
    const json = sub.toJSON();
    const result = await subscribePush({ endpoint: sub.endpoint, keys: json.keys, label: deviceLabel() });
    if (!result.ok) await sub.unsubscribe().catch(() => {});
    return result.ok;
  }, [vapidKey]);

  useEffect(() => {
    let live = true;
    (async () => {
      if (!vapidKey || !pushSupported() || pushChoice()) return;
      if (Notification.permission === "denied") return;
      if (Notification.permission === "default") return void (live && setState("ask"));
      // Already allowed on this device: make sure this account is connected to it.
      const registration = await navigator.serviceWorker.ready;
      const sub = await registration.pushManager.getSubscription();
      if (sub && (await pushState(sub.endpoint)).thisDevice) return;
      await subscribe();
    })().catch(() => {});
    return () => {
      live = false;
    };
  }, [vapidKey, subscribe]);

  if (state === "hidden") return null;

  return (
    <section className="mb-4 flex flex-col gap-3 rounded-[14px] border border-line bg-surface px-5 py-4 sm:flex-row sm:items-center" aria-live="polite" data-push-prompt={state}>
      <BellRing size={18} className="hidden shrink-0 text-primary sm:block" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-medium text-ink">{state === "on" ? t("Notifications are on for this device.") : t("Turn on notifications")}</p>
        <p className="mt-0.5 text-sm text-ink-muted">
          {state === "on"
            ? t("Choose what reaches you in Profile & Settings.")
            : state === "blocked"
              ? t("Notifications are blocked for ASCEND in this browser. Allow them in the browser’s site settings, then come back.")
              : t("Deadlines, verification requests and news from your squad reach this device, even when ASCEND is closed. You choose what is sent, and can turn it off at any time.")}
        </p>
      </div>
      {state === "ask" ? (
        <div className="flex shrink-0 gap-2">
          <Button
            size="sm"
            disabled={pending}
            data-push-allow
            onClick={() =>
              start(async () => {
                try {
                  const permission = await Notification.requestPermission();
                  if (permission === "denied") return setState("blocked");
                  if (permission !== "granted") return;
                  if (await subscribe()) {
                    rememberPushChoice(null);
                    setState("on");
                  }
                } catch {
                  setState("hidden");
                }
              })
            }
          >
            {pending ? t("Turning on…") : t("Turn on")}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={pending}
            data-push-later
            onClick={() => {
              rememberPushChoice("later");
              setState("hidden");
            }}
          >
            {t("Not now")}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
