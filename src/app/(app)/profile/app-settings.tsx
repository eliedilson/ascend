"use client";

import { BellRing, Download, Smartphone } from "lucide-react";
import { useCallback, useEffect, useState, useTransition } from "react";
import { IosSteps, useInstall } from "@/components/pwa";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/field";
import { useT } from "@/lib/i18n/client";
import { pushState, sendTestPush, subscribePush, unsubscribePush } from "./push-actions";

function keyBytes(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function deviceLabel(): string {
  const ua = navigator.userAgent;
  const device = /iphone/i.test(ua) ? "iPhone" : /ipad/i.test(ua) ? "iPad" : /android/i.test(ua) ? "Android" : /mac/i.test(ua) ? "Mac" : /windows/i.test(ua) ? "Windows" : "Device";
  const browser = /edg\//i.test(ua) ? "Edge" : /firefox/i.test(ua) ? "Firefox" : /chrome|crios/i.test(ua) ? "Chrome" : /safari/i.test(ua) ? "Safari" : "browser";
  return `${device} · ${browser}`;
}

export function InstallSection() {
  const { mode, install } = useInstall();
  const t = useT();
  return (
    <div className="flex items-start gap-3">
      <Smartphone size={18} className="mt-0.5 shrink-0 text-primary" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-medium text-ink">{t("Install on this device")}</p>
        <p className="mt-0.5 text-sm text-ink-muted" data-install-mode={mode ?? "loading"}>
          {mode === "installed" ? (
            t("ASCEND is installed here and opens full screen.")
          ) : mode === "prompt" ? (
            t("Adds ASCEND to your home screen. It opens full screen, like an app.")
          ) : mode === "ios" ? (
            <IosSteps />
          ) : mode === "manual" ? (
            t("Open your browser’s menu and choose Install app or Add to Home screen.")
          ) : (
            t("Checking this device…")
          )}
        </p>
        {mode === "prompt" ? (
          <Button size="sm" className="mt-3" onClick={() => void install()}>
            <Download size={15} aria-hidden /> {t("Install ASCEND")}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

type Status = "loading" | "unsupported" | "needs-install" | "blocked" | "off" | "on";

export function PushSection({ configured, vapidKey }: { configured: boolean; vapidKey: string }) {
  const { mode } = useInstall();
  const t = useT();
  const [status, setStatus] = useState<Status>("loading");
  const [devices, setDevices] = useState(0);
  const [note, setNote] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [pending, start] = useTransition();

  const check = useCallback(async () => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      // iPhones only offer push to the installed app.
      return setStatus(/iphone|ipad|ipod/i.test(navigator.userAgent) ? "needs-install" : "unsupported");
    }
    if (Notification.permission === "denied") return setStatus("blocked");
    const registration = await navigator.serviceWorker.ready;
    const sub = await registration.pushManager.getSubscription();
    const state = await pushState(sub?.endpoint ?? null);
    setDevices(state.devices);
    setStatus(sub && state.thisDevice ? "on" : "off");
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (configured) void check().catch(() => setStatus("unsupported"));
  }, [configured, check, mode]);

  const enable = () =>
    start(async () => {
      setNote(null);
      try {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          setStatus(permission === "denied" ? "blocked" : "off");
          return;
        }
        const registration = await navigator.serviceWorker.ready;
        const sub = (await registration.pushManager.getSubscription()) ?? (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(vapidKey) }));
        const json = sub.toJSON();
        const result = await subscribePush({ endpoint: sub.endpoint, keys: json.keys, label: deviceLabel() });
        if (!result.ok) {
          await sub.unsubscribe().catch(() => {});
          return setNote({ tone: "error", text: result.error });
        }
        await check();
      } catch {
        setNote({ tone: "error", text: t("This browser could not turn on push. Try again, or use the installed app.") });
      }
    });

  const disable = () =>
    start(async () => {
      setNote(null);
      const registration = await navigator.serviceWorker.ready;
      const sub = await registration.pushManager.getSubscription();
      if (sub) {
        const result = await unsubscribePush(sub.endpoint);
        if (!result.ok) return setNote({ tone: "error", text: result.error });
        await sub.unsubscribe().catch(() => {});
      }
      await check();
    });

  const test = () =>
    start(async () => {
      const result = await sendTestPush();
      setNote(result.ok ? { tone: "success", text: t("Sent. It should appear on this device in a few seconds.") } : { tone: "error", text: result.error });
    });

  const text: Record<Status, string> = {
    loading: t("Checking this device…"),
    unsupported: t("This browser does not support push notifications."),
    "needs-install": t("On iPhone and iPad, push works once ASCEND is on your home screen. Install it first, then open it from there."),
    blocked: t("Notifications are blocked for ASCEND in this browser. Allow them in the browser’s site settings, then come back."),
    off: t("Get deadlines, verification requests and squad activity on this device, even when ASCEND is closed."),
    on:
      devices > 1
        ? t.n(devices - 1, "Push is on for this device and {n} other. Choose what gets pushed in the table below.", "Push is on for this device and {n} others. Choose what gets pushed in the table below.", { n: devices - 1 })
        : t("Push is on for this device. Choose what gets pushed in the table below."),
  };

  return (
    <div className="flex items-start gap-3">
      <BellRing size={18} className="mt-0.5 shrink-0 text-primary" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-medium text-ink">{t("Push notifications")}</p>
        <p className="mt-0.5 text-sm text-ink-muted" data-push-status={configured ? status : "not-configured"}>
          {configured ? text[status] : t("Not set up on this server yet. Notifications still appear inside ASCEND.")}
        </p>
        {configured && status === "off" ? (
          <Button size="sm" className="mt-3" disabled={pending} onClick={enable}>
            {pending ? t("Turning on…") : t("Turn on push for this device")}
          </Button>
        ) : null}
        {configured && status === "on" ? (
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" disabled={pending} onClick={test}>
              {t("Send a test")}
            </Button>
            <Button size="sm" variant="ghost" disabled={pending} onClick={disable}>
              {t("Turn off for this device")}
            </Button>
          </div>
        ) : null}
        {note ? (
          <div className="mt-3">
            <Notice tone={note.tone}>{note.text}</Notice>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Before signing out, stop pushes for this account reaching this device. */
export function SignOutCleanup({ formId }: { formId: string }) {
  useEffect(() => {
    const form = document.getElementById(formId) as HTMLFormElement | null;
    if (!form) return;
    let done = false;
    const onSubmit = (e: SubmitEvent) => {
      if (done || !("serviceWorker" in navigator)) return;
      e.preventDefault();
      done = true;
      const finish = () => form.requestSubmit();
      const cleanup = navigator.serviceWorker.getRegistration().then(async (registration) => {
        const sub = await registration?.pushManager?.getSubscription();
        if (sub) {
          await unsubscribePush(sub.endpoint);
          await sub.unsubscribe();
        }
      });
      Promise.race([cleanup, new Promise((r) => setTimeout(r, 2500))]).then(finish, finish);
    };
    form.addEventListener("submit", onSubmit);
    return () => form.removeEventListener("submit", onSubmit);
  }, [formId]);
  return null;
}
