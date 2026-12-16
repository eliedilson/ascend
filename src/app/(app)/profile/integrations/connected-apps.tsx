"use client";

import { BookOpen, Check, Footprints, Moon, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { Field, Input, Notice } from "@/components/ui/field";
import { useT } from "@/lib/i18n/client";
import type { T } from "@/lib/i18n/translate";
import type { AutoChallenge, Connection, Imported } from "@/lib/integration-data";
import { APP_IDS, APPS, type AppId } from "@/lib/integration-meta";
import { connectOpenLibrary, disconnect, forgetImported, setAutoImport, type IntegrationResult } from "./actions";

type Props = { connections: Connection[]; ready: Record<AppId, boolean>; stored: Record<string, number>; recent: Imported[]; challenges: AutoChallenge[] };

function ago(iso: string | null, t: T): string {
  if (!iso) return t("not yet");
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 2) return t("just now");
  if (minutes < 60) return t("{n} min ago", { n: minutes });
  if (minutes < 1440) return t("{n} h ago", { n: Math.round(minutes / 60) });
  return t("{n} d ago", { n: Math.round(minutes / 1440) });
}

function AppCard({ id, connection, ready, stored, onDone }: { id: AppId; connection: Connection | undefined; ready: boolean; stored: number; onDone: (message: string) => void }) {
  const app = APPS[id];
  const t = useT();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"disconnect" | "forget" | null>(null);
  const [username, setUsername] = useState("");
  const run = (action: () => Promise<IntegrationResult<object>>, message: (r: object) => string) => {
    setError(null);
    start(async () => {
      const result = await action();
      setConfirm(null);
      if (!result.ok) return setError(result.error);
      onDone(message(result));
    });
  };
  const broken = connection?.status === "needs_reconnect";

  return (
    <Card data-app={id}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold text-ink">
            <span className="size-2.5 rounded-full" style={{ background: app.color }} aria-hidden />
            {app.name}
            {connection && !broken ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 text-[11px] font-medium text-success">
                <Check size={11} aria-hidden /> {t("Connected")}
              </span>
            ) : null}
            {broken ? <span className="rounded-full bg-warning/15 px-2 py-0.5 text-[11px] font-medium text-warning">{t("Needs reconnecting")}</span> : null}
          </h2>
          <p className="mt-1 text-sm text-ink-muted">{t("Feeds: {what}.", { what: t(app.feeds).toLowerCase() })}</p>
        </div>
        {connection ? (
          <p className="text-right text-xs text-ink-faint">
            {connection.external_name ?? t("Connected")}
            <span className="block">{t("Last import {when}", { when: ago(connection.last_synced_at, t) })}</span>
          </p>
        ) : null}
      </div>
      <p className="mt-3 text-sm text-ink-muted">
        <span className="text-ink">{t("What ASCEND reads:")}</span> {t(app.reads)}
      </p>
      {error ? (
        <div className="mt-3">
          <Notice>{error}</Notice>
        </div>
      ) : null}
      {connection?.last_error && !error ? (
        <div className="mt-3">
          <Notice tone="info">{t("Last import did not finish: {error}", { error: t(connection.last_error) })}</Notice>
        </div>
      ) : null}

      <div className="mt-4">
        {!ready ? (
          <p className="rounded-[10px] border border-dashed border-line px-3.5 py-3 text-sm text-ink-muted">
            {app.name === "Open Library"
              ? t("{app} is not set up on this ASCEND yet. Whoever runs it needs to add the server key for imports first.", { app: app.name })
              : t("{app} is not set up on this ASCEND yet. Whoever runs it needs to add the {app} keys first.", { app: app.name })}
          </p>
        ) : confirm === "disconnect" ? (
          <div className="space-y-2">
            <p className="text-sm text-ink">{t("Disconnect {app}? ASCEND stops importing and its access is withdrawn. Progress already logged stays on your challenges.", { app: app.name })}</p>
            <div className="flex gap-2">
              <Button variant="danger" size="sm" disabled={pending} onClick={() => run(() => disconnect(id), () => t("{app} is disconnected.", { app: app.name }))}>
                {t("Yes, disconnect")}
              </Button>
              <Button variant="ghost" size="sm" disabled={pending} onClick={() => setConfirm(null)}>
                {t("Cancel")}
              </Button>
            </div>
          </div>
        ) : connection ? (
          <div className="flex flex-wrap gap-2">
            {broken && app.kind === "oauth" ? (
              <a href={`/api/integrations/${id}/connect`} className={buttonClass("primary", "sm")}>
                {t("Reconnect {app}", { app: app.name })}
              </a>
            ) : null}
            <Button variant="secondary" size="sm" disabled={pending} onClick={() => setConfirm("disconnect")}>
              {t("Disconnect…")}
            </Button>
          </div>
        ) : app.kind === "oauth" ? (
          <a href={`/api/integrations/${id}/connect`} className={buttonClass("primary", "sm")}>
            {t("Connect {app}", { app: app.name })}
          </a>
        ) : (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              run(
                () => connectOpenLibrary(username),
                (r) =>
                  `${t("Open Library is connected.")}${"logged" in r && Number(r.logged) > 0 ? ` ${t.n(Number(r.logged), "{n} finished book was logged.", "{n} finished books were logged.", { n: Number(r.logged) })}` : ""}`,
              );
            }}
          >
            <div className="min-w-0 flex-1">
              <Field label={t("Open Library username")} htmlFor="ol-username" hint={t("Your reading log has to be public (Open Library → Settings → Privacy).")}>
                <Input id="ol-username" value={username} onChange={(e) => setUsername(e.target.value)} maxLength={120} autoComplete="off" placeholder={t("as in openlibrary.org/people/username")} required />
              </Field>
            </div>
            <Button type="submit" size="md" disabled={pending || username.trim().length < 2} className="mb-[26px]">
              {pending ? t("Checking…") : t("Connect")}
            </Button>
          </form>
        )}

        {!connection && stored > 0 ? (
          <div className="mt-4 border-t border-line pt-3">
            {confirm === "forget" ? (
              <div className="space-y-2">
                <p className="text-sm text-ink">
                  {t.n(
                    stored,
                    "Delete the {n} imported item from {app}? Running challenges lose the progress that came from them. Finished challenges keep their history.",
                    "Delete the {n} imported items from {app}? Running challenges lose the progress that came from them. Finished challenges keep their history.",
                    { n: stored, app: app.name },
                  )}
                </p>
                <div className="flex gap-2">
                  <Button variant="danger" size="sm" disabled={pending} onClick={() => run(() => forgetImported(id), () => t("What was imported from {app} has been deleted.", { app: app.name }))}>
                    {t("Yes, delete")}
                  </Button>
                  <Button variant="ghost" size="sm" disabled={pending} onClick={() => setConfirm(null)}>
                    {t("Cancel")}
                  </Button>
                </div>
              </div>
            ) : (
              <button type="button" className="text-sm text-ink-muted underline-offset-2 hover:text-ink hover:underline" onClick={() => setConfirm("forget")}>
                {t.n(stored, "ASCEND still holds {n} imported item from {app}. Delete them…", "ASCEND still holds {n} imported items from {app}. Delete them…", { n: stored, app: app.name })}
              </button>
            )}
          </div>
        ) : null}
      </div>
    </Card>
  );
}

function AutoRow({ c, connected }: { c: AutoChallenge; connected: AppId[] }) {
  const router = useRouter();
  const t = useT();
  const [pending, start] = useTransition();
  const [on, setOn] = useState(c.auto_import);
  const [error, setError] = useState<string | null>(null);
  const sources = c.apps.filter((a) => connected.includes(a));
  return (
    <li className="flex items-center gap-3 py-3">
      <div className="min-w-0 flex-1">
        <Link href={`/challenges/${c.id}`} className="block truncate text-sm font-medium text-ink hover:underline">
          {c.title}
        </Link>
        <p className="mt-0.5 text-xs text-ink-faint">
          {sources.length
            ? t("From {apps}", { apps: sources.map((a) => APPS[a].name).join(t(" and ")) })
            : t("Connect {apps} to log this automatically", { apps: c.apps.map((a) => APPS[a].name).join(t(" or ")) })}{" "}
          · {t("counted in {unit}", { unit: c.unit })}
        </p>
        {error ? (
          <p className="mt-1 text-xs text-danger" role="alert">
            {error}
          </p>
        ) : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={t("Log “{title}” automatically", { title: c.title })}
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            const next = !on;
            setOn(next);
            const result = await setAutoImport(c.id, next);
            if (!result.ok) {
              setOn(!next);
              return setError(result.error);
            }
            router.refresh();
          })
        }
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-60 ${on ? "bg-primary" : "bg-surface-3"}`}
      >
        <span className={`absolute left-0 top-0.5 size-5 rounded-full bg-white transition-transform ${on ? "translate-x-[22px]" : "translate-x-0.5"}`} />
      </button>
    </li>
  );
}

const KIND_ICON = { workout: Footprints, sleep: Moon, book: BookOpen } as const;

export function ConnectedApps({ connections, ready, stored, recent, challenges }: Props) {
  const router = useRouter();
  const t = useT();
  const [done, setDone] = useState<string | null>(null);
  const [syncing, startSync] = useTransition();
  const [syncNote, setSyncNote] = useState<{ ok: boolean; text: string } | null>(null);
  const connected = connections.filter((c) => c.status === "connected").map((c) => c.provider);

  const syncNow = () =>
    startSync(async () => {
      setSyncNote(null);
      const response = await fetch("/api/integrations/sync", { method: "POST" }).catch(() => null);
      const body = response ? ((await response.json().catch(() => null)) as { error?: string; outcomes?: { provider: AppId; status: string; logged?: number; error?: string }[] } | null) : null;
      if (!response?.ok || !body?.outcomes) return setSyncNote({ ok: false, text: body?.error ? t(body.error) : t("The import could not be started. Try again.") });
      const failed = body.outcomes.filter((o) => o.status === "failed" || o.status === "needs_reconnect");
      const logged = body.outcomes.reduce((sum, o) => sum + (o.logged ?? 0), 0);
      setSyncNote(
        failed.length
          ? { ok: false, text: failed.map((o) => `${APPS[o.provider].name}: ${o.error ? t(o.error) : t("could not be imported.")}`).join(" ") }
          : { ok: true, text: logged ? t.n(logged, "Up to date. {n} new entry was logged on your challenges.", "Up to date. {n} new entries were logged on your challenges.", { n: logged }) : t("Up to date. Nothing new to log.") },
      );
      router.refresh();
    });

  return (
    <div className="space-y-4">
      {done ? <Notice tone="success">{done}</Notice> : null}
      {APP_IDS.map((id) => (
        <AppCard
          key={`${id}-${connections.find((c) => c.provider === id)?.status ?? "none"}`}
          id={id}
          connection={connections.find((c) => c.provider === id)}
          ready={ready[id]}
          stored={stored[id] ?? 0}
          onDone={(message) => {
            setDone(message);
            router.refresh();
          }}
        />
      ))}

      <Card>
        <CardHeader eyebrow={t("Running challenges")} title={t("What gets logged automatically")} />
        {challenges.length === 0 ? (
          <EmptyState
            title={t("No matching challenge is running")}
            body={t("Automatic logging works on running challenges that count toward workouts, a sleep routine or books read. You choose that under “Counts toward” when you create a challenge.")}
          />
        ) : (
          <>
            <ul className="divide-y divide-line">
              {challenges.map((c) => (
                <AutoRow key={c.id} c={c} connected={connected} />
              ))}
            </ul>
            <p className="mt-3 text-xs text-ink-faint">
              {t("The challenge’s unit decides the amount: kilometres, miles, minutes, hours or steps are taken from the activity; anything else counts one per workout, one per night of at least seven hours, or one per finished book.")}
            </p>
          </>
        )}
      </Card>

      <Card>
        <CardHeader
          eyebrow={t("Imported")}
          title={t("Latest from your apps")}
          action={
            connected.length ? (
              <Button variant="secondary" size="sm" disabled={syncing} onClick={syncNow}>
                <RefreshCw size={14} aria-hidden className={syncing ? "animate-spin" : undefined} /> {syncing ? t("Importing…") : t("Import now")}
              </Button>
            ) : undefined
          }
        />
        {syncNote ? (
          <div className="mb-3">
            <Notice tone={syncNote.ok ? "success" : "error"}>{syncNote.text}</Notice>
          </div>
        ) : null}
        {recent.length === 0 ? (
          <p className="text-sm text-ink-muted">{connected.length ? t("Nothing imported yet. New activity appears here within a few hours, or straight away with Import now.") : t("Connect an app to see your activity here.")}</p>
        ) : (
          <ul className="divide-y divide-line" aria-label={t("Imported activity")}>
            {recent.map((a) => {
              const Icon = KIND_ICON[a.kind];
              const detail = [a.kind !== "book" && a.minutes ? `${Math.round(a.minutes)} min` : null, a.distance_km ? `${a.distance_km.toFixed(1)} km` : null].filter(Boolean).join(" · ");
              return (
                <li key={a.id} className="flex items-center gap-3 py-2.5">
                  <Icon size={16} className="shrink-0 text-ink-faint" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-ink">{a.title}</span>
                    <span className="block text-xs text-ink-faint">
                      {APPS[a.provider].name} · {t.date(a.occurred_on)}
                      {detail ? ` · ${detail}` : ""}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
