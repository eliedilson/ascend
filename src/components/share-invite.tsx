"use client";

import { Copy, Share2 } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { useT } from "@/lib/i18n/client";

const never = () => () => undefined;

/** An invite link with the ways people actually send one: WhatsApp, the phone's share sheet, or copy. */
export function ShareInvite({ link, message, id = "invite-link" }: { link: string; message: string; id?: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const canShare = useSyncExternalStore(never, () => typeof navigator.share === "function", () => false);
  const text = `${message} ${link}`;

  return (
    <div data-share-invite>
      <div className="flex gap-2">
        <label htmlFor={id} className="sr-only">
          {t("Invite link")}
        </label>
        <Input id={id} readOnly value={link} className="min-w-0 flex-1 font-mono text-sm" onFocus={(e) => e.currentTarget.select()} />
        <Button
          variant="secondary"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(link);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            } catch {
              setFailed(true);
            }
          }}
        >
          <Copy size={15} aria-hidden /> {copied ? t("Copied") : t("Copy")}
        </Button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer" className={buttonClass("primary", "sm")} data-share-whatsapp>
          {t("Send on WhatsApp")}
        </a>
        {canShare ? (
          <Button variant="secondary" size="sm" onClick={() => navigator.share({ text: message, url: link }).catch(() => undefined)} data-share-native>
            <Share2 size={15} aria-hidden /> {t("Share another way")}
          </Button>
        ) : null}
      </div>
      {failed ? (
        <p className="mt-2 text-sm text-danger" role="alert">
          {t("Copying isn’t available here. Select the link and copy it.")}
        </p>
      ) : null}
    </div>
  );
}
