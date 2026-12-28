import type { Metadata } from "next";
import { getT } from "@/lib/i18n/server";
import { InviteView } from "../invite-view";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Squad invite"), robots: { index: false } };
}

export default async function JoinPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ by?: string }> }) {
  const [{ code }, { by }] = await Promise.all([params, searchParams]);
  const valid = /^[a-f0-9]{16}$/i.test(code);
  return <InviteView code={valid ? code.toLowerCase() : "0000000000000000"} by={by && /^[A-Za-z0-9_.-]{1,40}$/.test(by) ? by : undefined} />;
}
