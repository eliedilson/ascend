import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { DreamForm, EMPTY_DREAM } from "../dream-form";

export const metadata: Metadata = { title: "New dream" };

export default function NewDreamPage() {
  return (
    <div className="rise-in max-w-3xl">
      <PageHeader eyebrow="Dream Builder" title="New dream" description="Say it plainly. ASCEND builds the roadmap from here." />
      <DreamForm initial={EMPTY_DREAM} />
    </div>
  );
}
