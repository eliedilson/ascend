import { requireAdmin } from "@/lib/admin-data";
import { AdminTabs } from "./admin-tabs";

export const metadata = { title: "Admin — ASCEND" };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <div>
      <div className="mb-6">
        <p className="eyebrow">ASCEND admin</p>
        <AdminTabs />
      </div>
      {children}
    </div>
  );
}
