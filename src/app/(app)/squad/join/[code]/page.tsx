import { redirect } from "next/navigation";

/** The older address of a squad invite. The invite page now lives where anyone can read it. */
export default async function OldJoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  redirect(`/join/${/^[a-f0-9]{16}$/i.test(code) ? code.toLowerCase() : "0000000000000000"}`);
}
