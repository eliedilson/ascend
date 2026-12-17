import type { Metadata } from "next";
import { LibraryView } from "@/components/library/library-view";
import { PageHeader } from "@/components/page-header";
import { getT } from "@/lib/i18n/server";
import { getReadingList, getShelves, loadUserBooks } from "@/lib/library/data";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Library") };
}

export default async function LibraryPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const { q } = await searchParams;
  const t = await getT();
  const [shelves, reading, own] = await Promise.all([getShelves(), getReadingList(), loadUserBooks()]);
  const query = (Array.isArray(q) ? q[0] : q) ?? "";

  return (
    <div>
      <PageHeader eyebrow={t("Library")} title={t("Free books to read here")} description={t("Take a book off the shelf and read it in ASCEND, page by page. Your place is kept for next time.")} />
      <LibraryView key={query} shelves={shelves} reading={reading} myBooks={own.ready ? own.books : null} initialQuery={query.slice(0, 80)} />
    </div>
  );
}
