import Link from "next/link";
import type { ReactNode } from "react";

/** The link inside a sentence about premium: t.rich("… <a>Premium</a> …", { a: premiumLink }). */
export const premiumLink = (children: ReactNode) => (
  <Link key="premium" href="/premium" className="font-medium text-primary hover:underline">
    {children}
  </Link>
);
