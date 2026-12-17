import type { Metadata } from "next";
import { Mail, Phone } from "lucide-react";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: t("Contact"),
    description: t("How to reach the team behind ASCEND."),
  };
}

const EMAIL = "comercial@utanhalab.com";
const PHONES = ["+244 940 903 704", "+244 929 098 998"];
const DEVELOPER = "Eli Edilson";
const FIELDS = [
  "Artificial Intelligence",
  "Computational Intelligence",
  "AI Systems Architecture",
  "Machine Learning",
  "Emerging Technologies & Scientific Innovation",
  "Odoo Expert",
  "Computer Scientist",
  "Software Engineer",
];

const row = "flex items-center gap-3 rounded-[10px] bg-surface-2/60 px-4 py-3.5 text-base text-ink transition-colors hover:bg-surface-2";
const icon = "grid h-9 w-9 shrink-0 place-items-center rounded-[8px] bg-surface-3 text-ink-muted";

export default async function ContactPage() {
  const t = await getT();
  return (
    <>
      <h1>{t("Contact")}</h1>
      <p>{t("Questions about ASCEND, premium or a partnership? Write or call us.")}</p>

      <h2 id="direct">{t("Direct contact")}</h2>
      <div className="mt-4 grid gap-2" data-contact="">
        <a href={`mailto:${EMAIL}`} className={row} style={{ color: "var(--text)", textDecoration: "none" }} data-contact-email="">
          <span className={icon} aria-hidden>
            <Mail size={17} />
          </span>
          <span className="min-w-0">
            <span className="block text-xs text-ink-faint">{t("Email")}</span>
            <span className="block break-all">{EMAIL}</span>
          </span>
        </a>
        {PHONES.map((phone) => (
          <a key={phone} href={`tel:${phone.replace(/\s/g, "")}`} className={row} style={{ color: "var(--text)", textDecoration: "none" }} data-contact-phone="">
            <span className={icon} aria-hidden>
              <Phone size={17} />
            </span>
            <span className="min-w-0">
              <span className="block text-xs text-ink-faint">{t("Phone")}</span>
              <span className="block tabular-nums">{phone}</span>
            </span>
          </a>
        ))}
      </div>

      <h2 id="developer">{t("Developed by")}</h2>
      <div className="mt-4 rounded-[10px] bg-surface-2/60 px-4 py-4" data-developer="">
        <p className="text-base font-medium" style={{ marginTop: 0, color: "var(--text)" }}>
          {DEVELOPER}
        </p>
        <p className="text-sm" style={{ marginTop: "0.375rem" }}>
          {FIELDS.join(" · ")}
        </p>
      </div>
    </>
  );
}
