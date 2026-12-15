import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { getDream } from "@/lib/dream-data";
import { DreamForm } from "../../dream-form";

export const metadata: Metadata = { title: "Edit dream" };

export default async function EditDreamPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const detail = await getDream(id);
  if (!detail) notFound();
  const d = detail.dream;
  const text = (n: number | null) => (n === null ? "" : String(n));

  return (
    <div className="rise-in max-w-3xl">
      <PageHeader eyebrow="Dream Builder" title="Edit dream" description="Changed the numbers? Rebuild the roadmap afterwards to bring it up to date." />
      <DreamForm
        dreamId={d.id}
        initial={{
          title: d.title,
          description: d.description,
          category: d.category,
          target_date: d.target_date ?? "",
          visibility: d.visibility,
          currency: d.currency,
          estimated_cost: text(d.estimated_cost),
          saved_amount: d.saved_amount ? String(d.saved_amount) : "",
          monthly_saving: text(d.monthly_saving),
        }}
      />
    </div>
  );
}
