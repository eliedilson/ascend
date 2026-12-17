"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/field";
import { useT } from "@/lib/i18n/client";

type Group = "challenges" | "dreams" | "mission";
type Field = { key: string; label: string; before: string; after: string };
type Entity = { key: string; group: Group; heading: string; fields: Field[] };
type Preview = { entities: Entity[]; more: boolean; next: number; partial: boolean };
type Note = { tone: "error" | "success" | "info"; text: string };

const GROUPS: Group[] = ["challenges", "dreams", "mission"];

function readPreview(data: unknown): Preview | null {
  const d = data as Partial<Preview> | null;
  if (!d || !Array.isArray(d.entities)) return null;
  const entities = d.entities.filter(
    (e): e is Entity =>
      !!e && typeof e.key === "string" && typeof e.heading === "string" && GROUPS.includes(e.group) && Array.isArray(e.fields) &&
      e.fields.every((f) => f && typeof f.key === "string" && typeof f.label === "string" && typeof f.before === "string" && typeof f.after === "string"),
  );
  return { entities, more: d.more === true, next: typeof d.next === "number" ? d.next : 0, partial: d.partial === true };
}

/**
 * Three steps, and nothing is saved before the last one: ask ASCEND AI what it would
 * change, show every change next to what is there now, save only what stays ticked.
 */
export function TranslateFlow() {
  const t = useT();
  const router = useRouter();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<"checking" | "saving" | null>(null);
  const [note, setNote] = useState<Note | null>(null);
  /** Where the next run starts, when one run could not hold everything. */
  const [rest, setRest] = useState<number | null>(null);
  const top = useRef<HTMLDivElement>(null);

  const groupTitle: Record<Group, string> = { challenges: t("Challenges"), dreams: t("Dreams"), mission: t("Mission") };
  const inLanguage = t.locale === "pt" ? t("In Portuguese") : t("In English");

  async function check(offset: number) {
    setNote(null);
    setBusy("checking");
    try {
      const response = await fetch("/api/translate-saved", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ offset }) });
      const data = await response.json().catch(() => null);
      const found = response.ok ? readPreview(data) : null;
      if (!found) return setNote({ tone: "error", text: data?.error ?? t("Translation isn’t available right now. Nothing was changed. Try again later.") });
      setRest(found.more ? found.next : null);
      if (!found.entities.length) {
        setPreview(null);
        return setNote({
          tone: "info",
          text: found.partial
            ? t("Part of your text could not be checked this time. Nothing was changed. Try again later.")
            : found.more
              ? t("Nothing in this part needs translating. There is more to check.")
              : t.locale === "pt"
                ? t("Nothing needs translating. Your saved text is already in Portuguese.")
                : t("Nothing needs translating. Your saved text is already in English."),
        });
      }
      setOff(new Set());
      setPreview(found);
    } catch {
      setNote({ tone: "error", text: t("Translation isn’t available right now. Nothing was changed. Try again later.") });
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    if (!preview) return;
    const items = preview.entities.filter((e) => !off.has(e.key)).flatMap((e) => e.fields.map((f) => ({ key: f.key, text: f.after })));
    if (!items.length) return;
    setNote(null);
    setBusy("saving");
    try {
      const response = await fetch("/api/translate-saved", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items }) });
      const data = await response.json().catch(() => null);
      if (!response.ok || data?.ok !== true) return setNote({ tone: "error", text: data?.error ?? t("The translations could not be saved. Nothing was changed. Try again.") });
      setPreview(null);
      setNote({ tone: "success", text: rest !== null ? t("Saved. There is more to check.") : t("Saved. Nothing else was changed.") });
      router.refresh();
      top.current?.focus();
    } catch {
      setNote({ tone: "error", text: t("The translations could not be saved. Nothing was changed. Try again.") });
    } finally {
      setBusy(null);
    }
  }

  function cancel() {
    setPreview(null);
    setRest(null);
    setNote({ tone: "info", text: t("Nothing was changed.") });
    top.current?.focus();
  }

  const toggle = (key: string) =>
    setOff((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const chosen = preview ? preview.entities.filter((e) => !off.has(e.key)).length : 0;

  if (preview) {
    return (
      <div data-translate-state="preview">
        <Card>
          <h2 className="text-base font-semibold tracking-tight text-ink">{t("Look through the changes")}</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
            {t("Nothing has been saved yet. Untick anything you want to keep as it is, then save. Progress, XP, dates and privacy are never touched.")}
          </p>
          {preview.partial ? (
            <div className="mt-4">
              <Notice tone="info">{t("Part of your text could not be checked this time. You can run this again later for the rest.")}</Notice>
            </div>
          ) : null}

          {GROUPS.map((group) => {
            const entities = preview.entities.filter((e) => e.group === group);
            if (!entities.length) return null;
            return (
              <section key={group} className="mt-6" data-translate-group={group} aria-labelledby={`translate-${group}`}>
                <h3 id={`translate-${group}`} className="text-sm font-medium text-ink">
                  {groupTitle[group]}
                </h3>
                <ul className="mt-2.5 space-y-2.5">
                  {entities.map((e) => {
                    const id = `keep-${e.key.replace(/[^a-z0-9]/gi, "-")}`;
                    const on = !off.has(e.key);
                    return (
                      <li key={e.key} className="rounded-[10px] bg-surface-2/60 p-4" data-translate-item={e.key} data-on={on ? "yes" : "no"}>
                        <div className="flex items-start gap-3">
                          <input
                            id={id}
                            type="checkbox"
                            checked={on}
                            disabled={busy !== null}
                            onChange={() => toggle(e.key)}
                            className="mt-0.5 size-5 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                          />
                          <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer break-words text-sm font-medium text-ink">
                            {e.heading}
                          </label>
                        </div>
                        <div className="mt-3 hidden grid-cols-2 gap-x-5 pl-8 text-xs text-ink-faint sm:grid" aria-hidden>
                          <span>{t("Now")}</span>
                          <span>{inLanguage}</span>
                        </div>
                        <dl className={on ? "mt-3 space-y-3 sm:mt-1.5 sm:pl-8" : "mt-3 space-y-3 opacity-50 sm:mt-1.5 sm:pl-8"}>
                          {e.fields.map((f) => (
                            <div key={f.key} data-translate-field={f.key}>
                              {f.label ? <dt className="text-xs text-ink-faint">{f.label}</dt> : null}
                              <dd className="mt-1 grid gap-x-5 gap-y-1.5 sm:grid-cols-2">
                                <p className="min-w-0 whitespace-pre-wrap break-words text-sm leading-relaxed text-ink-muted" data-before>
                                  <span className="block text-xs text-ink-faint sm:sr-only">{t("Now")}</span>
                                  {f.before}
                                </p>
                                <p className="min-w-0 whitespace-pre-wrap break-words text-sm leading-relaxed text-ink" data-after lang={t.locale}>
                                  <span className="block text-xs text-ink-faint sm:sr-only">{inLanguage}</span>
                                  {f.after}
                                </p>
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}

          {note ? (
            <div className="mt-5">
              <Notice tone={note.tone}>{note.text}</Notice>
            </div>
          ) : null}
          <div className="mt-6 flex flex-wrap items-center gap-2">
            <Button onClick={save} disabled={busy !== null || chosen === 0} data-translate-save>
              {busy === "saving" ? t("Saving…") : t.n(chosen, "Save {n} translation", "Save {n} translations")}
            </Button>
            <Button variant="ghost" onClick={cancel} disabled={busy !== null}>
              {t("Cancel")}
            </Button>
          </div>
          {preview.more ? <p className="mt-3 text-sm text-ink-faint">{t("You have more saved text than fits in one go. After saving, you can check the rest.")}</p> : null}
        </Card>
      </div>
    );
  }

  return (
    <div data-translate-state={busy === "checking" ? "checking" : "start"}>
      <Card>
        <div ref={top} tabIndex={-1} className="outline-none">
          <h2 className="text-base font-semibold tracking-tight text-ink">{t("How it works")}</h2>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-ink-muted">
            <li>{t("ASCEND AI reads your saved text and picks out what is in another language.")}</li>
            <li>{t("You see each change next to what you have now, and untick what you want to keep.")}</li>
            <li>{t("Only what you confirm is saved. Cancelling changes nothing.")}</li>
          </ol>
          <p className="mt-3 text-sm leading-relaxed text-ink-faint">
            {t("Challenges from the library are already shown in your language. Proofs, your journal, posts, comments and conversations are never changed.")}
          </p>
        </div>
        {note ? (
          <div className="mt-5" data-translate-note={note.tone}>
            <Notice tone={note.tone}>{note.text}</Notice>
          </div>
        ) : null}
        <div className="mt-5" aria-live="polite">
          <Button onClick={() => void check(rest ?? 0)} disabled={busy !== null} data-translate-check>
            {busy === "checking" ? t("Checking your text…") : rest !== null ? t("Check the rest") : t("See what would change")}
          </Button>
          {busy === "checking" ? <p className="mt-2 text-sm text-ink-faint">{t("This can take up to a minute.")}</p> : null}
        </div>
      </Card>
    </div>
  );
}
