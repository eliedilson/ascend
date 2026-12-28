import { NextResponse } from "next/server";
import { getT } from "@/lib/i18n/server";
import { CATEGORY_LABELS, KIND_LABELS, METHOD_LABELS, daysInMonth, isMonth, type MoneyKind, type MoneyMethod } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";

type Row = { spent_on: string; kind: MoneyKind; category: string; method: MoneyMethod; amount: number | string; note: string | null };

/** One month of the person's own money log as a spreadsheet file. */
export async function GET(request: Request) {
  const month = new URL(request.url).searchParams.get("m");
  if (!isMonth(month)) return new NextResponse("Not found", { status: 404 });
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new NextResponse("Sign in first", { status: 401 });

  const { data, error } = await supabase
    .from("money_entries")
    .select("spent_on, kind, category, method, amount, note")
    .eq("user_id", user.id)
    .gte("spent_on", `${month}-01`)
    .lte("spent_on", `${month}-${String(daysInMonth(month)).padStart(2, "0")}`)
    .order("spent_on", { ascending: true })
    .order("created_at", { ascending: true })
    .limit(5000);
  if (error) return new NextResponse("Not available", { status: 404 });

  const t = await getT();
  // Spreadsheet programs set to Portuguese expect semicolons between columns and a decimal comma.
  const pt = t.locale === "pt";
  const separator = pt ? ";" : ",";
  const cell = (value: string) => {
    // A cell that starts like a formula is written as text, so opening the file can never run one.
    const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return safe.includes(separator) || /["\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const amount = (n: number) => (pt ? n.toFixed(2).replace(".", ",") : n.toFixed(2));
  const lines = [
    [t("Date"), t("Kind"), t("Category"), t("Paid with"), t("Amount"), t("Note")].map(cell).join(separator),
    ...((data ?? []) as Row[]).map((r) =>
      [r.spent_on, t(KIND_LABELS[r.kind]), t(CATEGORY_LABELS[r.category] ?? r.category), r.kind === "expense" ? t(METHOD_LABELS[r.method]) : "", amount(Number(r.amount)), r.note ?? ""]
        .map(cell)
        .join(separator),
    ),
  ];
  // The mark at the start tells spreadsheet programs the file is UTF-8, so accents come out right.
  return new NextResponse(`\uFEFF${lines.join("\r\n")}\r\n`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="ascend-money-${month}.csv"`,
      "cache-control": "private, no-store",
    },
  });
}
