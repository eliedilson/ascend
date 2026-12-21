import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/field";
import { getReminderOverview, getUsers, shortDate, USER_FILTERS, USERS_PAGE, type UserFilter } from "@/lib/admin-data";
import { emailConfigured } from "@/lib/email";
import { OnboardingReminders } from "./onboarding-reminders";

const FILTER_LABELS: Record<UserFilter, string> = {
  all: "Everyone",
  reported: "With open reports",
  suspended: "Suspended",
  admins: "Admins",
  not_onboarded: "Not finished onboarding",
};

export default async function AdminUsersPage({ searchParams }: { searchParams: Promise<{ q?: string; filter?: string; page?: string }> }) {
  const params = await searchParams;
  const q = (params.q ?? "").trim().slice(0, 80);
  const filter = (USER_FILTERS as readonly string[]).includes(params.filter ?? "") ? (params.filter as UserFilter) : "all";
  const page = Math.max(1, Math.min(10_000, Number.parseInt(params.page ?? "1", 10) || 1));
  const [{ total, rows }, reminders] = await Promise.all([getUsers(q, filter, page), getReminderOverview()]);
  const pages = Math.max(1, Math.ceil(total / USERS_PAGE));
  const link = (p: number) => `/admin/users?${new URLSearchParams({ ...(q ? { q } : {}), ...(filter !== "all" ? { filter } : {}), ...(p > 1 ? { page: String(p) } : {}) })}`;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Users</h1>
        <p className="mt-2 text-ink-muted">Find an account by name, username or email.</p>
      </div>

      {reminders ? <OnboardingReminders overview={reminders} emailReady={emailConfigured()} /> : null}

      <form method="get" className="grid gap-3 sm:grid-cols-[1fr_14rem_auto]" role="search">
        <div>
          <label htmlFor="q" className="sr-only">
            Search users
          </label>
          <Input id="q" name="q" type="search" defaultValue={q} placeholder="Name, username or email" maxLength={80} />
        </div>
        <div>
          <label htmlFor="filter" className="sr-only">
            Show
          </label>
          <Select id="filter" name="filter" defaultValue={filter}>
            {USER_FILTERS.map((f) => (
              <option key={f} value={f}>
                {FILTER_LABELS[f]}
              </option>
            ))}
          </Select>
        </div>
        <button type="submit" className={buttonClass("secondary")}>
          Search
        </button>
      </form>

      <p className="text-sm text-ink-muted" aria-live="polite">
        {total} {total === 1 ? "account" : "accounts"}
        {q ? ` matching “${q}”` : ""}
      </p>

      {rows.length === 0 ? (
        <EmptyState title="No accounts found" body="Try a different search or filter." />
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-[14px] border border-line bg-surface">
          {rows.map((u) => (
            <li key={u.id}>
              <Link href={`/admin/users/${u.id}`} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2">
                <Avatar url={u.avatar_url} name={u.display_name || u.username} frame={u.frame} />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="truncate text-sm font-medium text-ink">{u.display_name || u.username}</span>
                    {u.is_admin ? <span className="rounded-[8px] bg-primary-soft px-2 py-0.5 text-[11px] font-medium text-primary">Admin</span> : null}
                    {u.suspended_at ? <span className="rounded-[8px] bg-danger-soft px-2 py-0.5 text-[11px] font-medium text-danger">Suspended</span> : null}
                    {u.open_reports > 0 ? (
                      <span className="rounded-[8px] bg-warning/15 px-2 py-0.5 text-[11px] font-medium text-warning">
                        {u.open_reports} open {u.open_reports === 1 ? "report" : "reports"}
                      </span>
                    ) : null}
                    {!u.onboarded ? <span className="rounded-[8px] bg-surface-3 px-2 py-0.5 text-[11px] font-medium text-ink-muted">Onboarding</span> : null}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-ink-faint">
                    @{u.username} · {u.email ?? "no email"}
                  </span>
                </span>
                <span className="hidden shrink-0 text-right text-xs text-ink-muted sm:block">
                  <span className="block">
                    Level {u.level} · {u.squad ?? "No squad"}
                  </span>
                  <span className="block text-ink-faint">Active {shortDate(u.last_active)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {pages > 1 ? (
        <nav aria-label="Pages" className="flex items-center justify-between">
          {page > 1 ? (
            <Link href={link(page - 1)} className={buttonClass("secondary", "sm")}>
              Previous
            </Link>
          ) : (
            <span />
          )}
          <span className="text-sm text-ink-muted">
            Page {Math.min(page, pages)} of {pages}
          </span>
          {page < pages ? (
            <Link href={link(page + 1)} className={buttonClass("secondary", "sm")}>
              Next
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}
