"use client";

import { TrendingUp } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { markCelebrated, shareBadge } from "@/app/(app)/notifications/actions";
import { BadgeIcon } from "@/components/badge-icon";
import { Button } from "@/components/ui/button";
import type { Celebration as CelebrationData } from "@/lib/coach";
import { useT } from "@/lib/i18n/client";
import { PILLAR_META } from "@/lib/pillars";

/** Shown once for each new badge or level, wherever the person is when it happens. */
export function Celebration({ data }: { data: CelebrationData }) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const [shared, setShared] = useState<Record<string, "done" | string>>({});
  const [closed, setClosed] = useState(false);
  const [pending, start] = useTransition();

  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
  }, []);

  if (closed) return null;
  const close = () =>
    start(async () => {
      await markCelebrated();
      dialog.current?.close();
      setClosed(true);
    });

  const count = data.badges.length + (data.level ? 1 : 0);
  return (
    <dialog
      ref={dialog}
      aria-labelledby="celebration-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      className="m-auto w-[min(92vw,26rem)] rounded-[18px] border border-line bg-surface p-0 text-ink backdrop:bg-black/70 backdrop:backdrop-blur-sm"
    >
      <div className="max-h-[85dvh] overflow-y-auto p-6 text-center sm:p-8">
        <p className="eyebrow">{count > 1 ? t("Achievements unlocked") : data.level ? t("Level up") : t("Badge earned")}</p>
        <h2 id="celebration-title" className="mt-2 text-xl font-semibold tracking-tight">
          {data.level ? `${t("Level {n}", { n: data.level.level })} · ${t(data.level.title)}` : t(data.badges[0].name)}
        </h2>

        <ul className="mt-6 space-y-5">
          {data.level ? (
            <li className="flex flex-col items-center">
              <Medal color="var(--primary)">
                <TrendingUp size={30} aria-hidden />
              </Medal>
              <p className="mt-3 text-sm text-ink-muted">{t("Earned through verified work across every pillar. A new title is yours.")}</p>
              {data.level.frame || data.level.mission ? (
                <ul className="mt-3 space-y-1 text-sm text-ink">
                  {data.level.frame ? (
                    <li>
                      {t.rich(
                        "Unlocked: the <b>{frame}</b> profile frame — <a>wear it</a>",
                        {
                          b: (c) => (
                            <span key="frame" className="font-medium">
                              {c}
                            </span>
                          ),
                          a: (c) => (
                            <Link key="wear" href="/profile#frame" onClick={close} className="underline underline-offset-2">
                              {c}
                            </Link>
                          ),
                        },
                        { frame: t(data.level.frame) },
                      )}
                    </li>
                  ) : null}
                  {data.level.mission ? (
                    <li>
                      {t("Unlocked: a special mission —")}{" "}
                      <Link href="/challenges?tab=library" onClick={close} className="underline underline-offset-2">
                        {t(data.level.mission)}
                      </Link>
                    </li>
                  ) : null}
                </ul>
              ) : null}
            </li>
          ) : null}
          {data.badges.map((b, i) => (
            <li key={b.id} className="flex flex-col items-center" style={{ animationDelay: `${i * 120}ms` }}>
              <Medal color={b.pillar ? PILLAR_META[b.pillar].color : "var(--primary)"}>
                <BadgeIcon icon={b.icon} size={30} />
              </Medal>
              {data.level || i > 0 ? <p className="mt-3 font-medium">{t(b.name)}</p> : null}
              <p className="mt-1 text-sm text-ink-muted">{t(b.description)}</p>
              {data.inSquad ? (
                shared[b.id] === "done" ? (
                  <p role="status" className="mt-2 text-sm text-success">
                    {t("Shared with your squad.")}
                  </p>
                ) : (
                  <>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="mt-2"
                      disabled={pending}
                      onClick={() =>
                        start(async () => {
                          const result = await shareBadge(b.id);
                          setShared((s) => ({ ...s, [b.id]: result.ok ? "done" : result.error }));
                        })
                      }
                    >
                      {t("Share with my squad")}
                    </Button>
                    {shared[b.id] ? (
                      <p role="alert" className="mt-1 text-sm text-danger">
                        {shared[b.id]}
                      </p>
                    ) : null}
                  </>
                )
              ) : null}
            </li>
          ))}
        </ul>

        <Button className="mt-7 w-full" onClick={close} disabled={pending} autoFocus>
          {t("Keep climbing")}
        </Button>
      </div>
    </dialog>
  );
}

function Medal({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <span className="relative grid h-20 w-20 place-items-center">
      <span aria-hidden className="ring-burst absolute inset-0 rounded-full border-2" style={{ borderColor: color }} />
      <span
        className="badge-pop relative grid h-20 w-20 place-items-center rounded-full border"
        style={{ color, borderColor: `color-mix(in srgb, ${color} 55%, transparent)`, background: `color-mix(in srgb, ${color} 14%, transparent)` }}
      >
        {children}
      </span>
    </span>
  );
}
