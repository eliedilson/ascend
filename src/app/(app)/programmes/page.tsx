import { redirect } from "next/navigation";

/** The programmes are listed under Challenges. */
export default function ProgrammesPage() {
  redirect("/challenges?tab=programmes");
}
