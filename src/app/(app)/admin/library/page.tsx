import { getAdminTemplates } from "@/lib/admin-data";
import { LibraryManager } from "./library-manager";

export default async function AdminLibraryPage() {
  const templates = await getAdminTemplates();
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Library</h1>
        <p className="mt-2 max-w-2xl text-ink-muted">
          The challenge templates everyone can start from, and the ones members published for their squads. Changes never touch copies people have already made.
        </p>
      </div>
      <LibraryManager templates={templates} />
    </div>
  );
}
