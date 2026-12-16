import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { DreamCard } from "@/components/dream-card";
import { PageHeader } from "@/components/page-header";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/card";
import { getDreams } from "@/lib/dream-data";
import { getT } from "@/lib/i18n/server";
import { tx } from "@/lib/plan";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Dream Builder") };
}

export default async function DreamsPage() {
  const [dreams, t] = await Promise.all([getDreams(), getT()]);
  const current = dreams.filter((d) => d.status !== "archived");
  const archived = dreams.filter((d) => d.status === "archived");

  return (
    <div className="rise-in">
      <PageHeader
        eyebrow={t("Dream Builder")}
        title={t("Your dreams")}
        description={t("Name the big things you want. ASCEND turns each one into a roadmap: honest feasibility, real costs, milestones and the challenges that get you there.")}
        action={
          <Link href="/dreams/new" className={buttonClass("primary", "md")}>
            <Plus size={16} aria-hidden /> {t("New dream")}
          </Link>
        }
      />

      {current.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {current.map((d) => (
            <DreamCard key={d.id} dream={d} />
          ))}
        </div>
      ) : (
        <EmptyState
          title={t("No dreams yet")}
          body={t("A car, a home, a company, a language, a trip, financial independence — start with the one you think about most.")}
          action={
            <Link href="/dreams/new" className={buttonClass("primary", "sm")}>
              {t("Add your first dream")}
            </Link>
          }
        />
      )}

      {archived.length ? (
        <section className="mt-10">
          <h2 className="mb-3 text-sm font-medium text-ink-muted">{tx(t, "Archived", "dreams")}</h2>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {archived.map((d) => (
              <DreamCard key={d.id} dream={d} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
