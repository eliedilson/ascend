import type { Metadata } from "next";
import { LibraryView } from "@/components/library/library-view";
import { PageHeader } from "@/components/page-header";
import { getT } from "@/lib/i18n/server";
import { getReadingList, getShelves, loadUserBooks } from "@/lib/library/data";
import { getPremium } from "@/lib/premium";
import { FREE_USER_BOOKS, isFree, PREMIUM_USER_BOOKS } from "@/lib/premium-limits";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Library") };
}

export default async function LibraryPage({ searchParams }: { searchParams: Promise<{ q?: string | string[]; lang?: string | string[] }> }) {
  const { q, lang } = await searchParams;
  const t = await getT();
  const [shelves, reading, own, premium] = await Promise.all([getShelves(), getReadingList(), loadUserBooks(), getPremium()]);
  const query = (Array.isArray(q) ? q[0] : q) ?? "";

  return (
    <div>
      <PageHeader eyebrow={t("Library")} title={t("Books to read here")} description={t("Take a book off the shelf and read it in ASCEND, page by page. Your place is kept for next time.")} />
      <LibraryView key={query} shelves={shelves} reading={reading} myBooks={own.ready ? own.books : null} initialQuery={query.slice(0, 80)} initialPortuguese={lang === "pt"} bookLimit={isFree(premium) ? FREE_USER_BOOKS : PREMIUM_USER_BOOKS} />
    </div>
  );
}
