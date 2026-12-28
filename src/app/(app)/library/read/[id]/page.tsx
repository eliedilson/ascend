import type { Metadata } from "next";
import { Reader } from "@/components/library/reader";
import { getT } from "@/lib/i18n/server";
import { getReadingPosition } from "@/lib/library/data";
import { getSession } from "@/lib/data";

const bookIdFrom = (raw: string) => {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
};

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Library") };
}

export default async function ReadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const bookId = bookIdFrom(id);
  const [saved, { user }] = await Promise.all([getReadingPosition(bookId).catch(() => null), getSession()]);
  return <Reader key={bookId} bookId={bookId} saved={saved} userId={user.id} />;
}
