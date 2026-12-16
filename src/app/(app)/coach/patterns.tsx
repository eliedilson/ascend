import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/ui/card";
import { getT } from "@/lib/i18n/server";
import type { Insight } from "@/lib/insights";

/** Patterns in the person's own activity, each with the evidence it rests on. */
export async function Patterns({ insights, sessions }: { insights: Insight[]; sessions: number }) {
  const t = await getT();
  return (
    <div data-patterns>
      <p className="mb-4 max-w-2xl text-sm leading-relaxed text-ink-muted">
        {t("These are counts over your own logs and verified challenges. No AI is involved, nothing is guessed, and each one says what it is based on. They are observations, not instructions: nothing changes unless you change it.")}
      </p>
      {insights.length ? (
        <ul className="stagger grid gap-3 md:grid-cols-2">
          {insights.map((i) => (
            <li key={i.key} className="rounded-[14px] border border-line bg-surface p-5" data-insight={i.key}>
              <h2 className="font-medium text-ink">{i.title}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{i.detail}</p>
              <p className="mt-3 border-t border-line pt-3 text-xs text-ink-faint" data-insight-basis>
                {t("Based on: {basis}", { basis: i.basis })}
              </p>
              {i.action ? (
                <Link href={i.action.href} className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary hover:text-primary-hover">
                  {i.action.label} <ArrowRight size={14} aria-hidden />
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          title={t("Not enough to go on yet")}
          body={
            sessions
              ? t.n(
                  sessions,
                  "You have logged {n} session in the last eight weeks. Patterns appear once there are at least eight, so that they mean something.",
                  "You have logged {n} sessions in the last eight weeks. Patterns appear once there are at least eight, so that they mean something.",
                  { n: String(sessions) },
                )
              : t("Patterns appear once you have logged a few weeks of sessions. Until then there is nothing honest to say.")
          }
        />
      )}
    </div>
  );
}
