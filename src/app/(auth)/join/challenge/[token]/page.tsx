import type { Metadata } from "next";
import { getT } from "@/lib/i18n/server";
import { InviteView } from "../../invite-view";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("A challenge to do together"), robots: { index: false } };
}

export default async function JoinChallengePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <InviteView token={/^[a-f0-9]{20}$/.test(token) ? token : "00000000000000000000"} />;
}
