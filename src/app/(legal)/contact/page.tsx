import type { Metadata } from "next";
import { Mail, Phone } from "lucide-react";
import { CopyValue } from "@/components/copy-value";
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

const row = "flex items-center gap-1 rounded-[10px] bg-surface-2/60 pr-2 transition-colors hover:bg-surface-2";
const link = "flex min-w-0 flex-1 items-center gap-3 px-4 py-3.5 text-base";
const plain = { color: "var(--text)", textDecoration: "none" } as const;
const icon = "grid h-9 w-9 shrink-0 place-items-center rounded-[8px] bg-surface-3 text-ink-muted";

export default async function ContactPage() {
  const t = await getT();
  return (
    <>
      <h1>{t("Contact")}</h1>
      <p>{t("Questions about ASCEND, premium or a partnership? Write or call us.")}</p>

      <h2 id="direct">{t("Direct contact")}</h2>
      <div className="mt-4 grid gap-2" data-contact="">
        <div className={row}>
          <a href={`mailto:${EMAIL}?subject=ASCEND`} className={link} style={plain} data-contact-email="">
            <span className={icon} aria-hidden>
              <Mail size={17} />
            </span>
            <span className="min-w-0">
              <span className="block text-xs text-ink-faint">{t("Email")}</span>
              <span className="block break-all">{EMAIL}</span>
            </span>
          </a>
          <CopyValue value={EMAIL} label={t("Copy the email address")} />
        </div>
        {PHONES.map((phone) => (
          <div key={phone} className={row}>
            <a href={`tel:${phone.replace(/\s/g, "")}`} className={link} style={plain} data-contact-phone="">
              <span className={icon} aria-hidden>
                <Phone size={17} />
              </span>
              <span className="min-w-0">
                <span className="block text-xs text-ink-faint">{t("Phone")}</span>
                <span className="block tabular-nums">{phone}</span>
              </span>
            </a>
            <CopyValue value={phone} label={t("Copy the phone number")} />
          </div>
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
