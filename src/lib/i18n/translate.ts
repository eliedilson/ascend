import type { ReactNode } from "react";
import { INTL_LOCALE, type Locale } from "./config";
// Loaded here because every message shown to a person passes through this file: the rules' own sentences are set before any form is checked.
import "../validation-messages";

export type Messages = Record<string, string>;
type Vars = Record<string, string | number>;
type Tags = Record<string, (children: string) => ReactNode>;

/**
 * The English sentence is the key. A sentence with no translation is shown in English,
 * so a missing entry is never a broken screen.
 */
export type T = {
  (text: string, vars?: Vars): string;
  /** Singular or plural by count. `{n}` is the count, formatted for the language. */
  n: (count: number, one: string, other: string, vars?: Vars) => string;
  /** A sentence with elements inside: t.rich("Read the <a>terms</a>.", { a: (c) => <Link href="/terms">{c}</Link> }) */
  rich: (text: string, tags: Tags, vars?: Vars) => ReactNode[];
  /** A calendar day (YYYY-MM-DD or a timestamp), e.g. Dec 16, 2026 / 16/12/2026 written out. */
  date: (iso: string, options?: Intl.DateTimeFormatOptions) => string;
  num: (value: number, options?: Intl.NumberFormatOptions) => string;
  locale: Locale;
  /** For toLocaleString and Intl: "en-US" or "pt-PT". */
  intl: string;
};

const fill = (text: string, vars?: Vars) => (vars ? text.replace(/\{(\w+)\}/g, (whole, key: string) => (key in vars ? String(vars[key]) : whole)) : text);

export function makeT(locale: Locale, messages: Messages | null): T {
  const intl = INTL_LOCALE[locale];
  const look = (text: string) => (messages && Object.prototype.hasOwnProperty.call(messages, text) ? messages[text] : text);
  const t = ((text: string, vars?: Vars) => fill(look(text), vars)) as T;
  t.n = (count, one, other, vars) => fill(look(count === 1 ? one : other), { n: count.toLocaleString(intl), ...vars });
  t.rich = (text, tags, vars) => {
    const out: ReactNode[] = [];
    const source = fill(look(text), vars);
    const pattern = /<(\w+)>(.*?)<\/\1>/g;
    let last = 0;
    for (let m = pattern.exec(source); m; m = pattern.exec(source)) {
      if (m.index > last) out.push(source.slice(last, m.index));
      out.push(tags[m[1]] ? tags[m[1]](m[2]) : m[2]);
      last = m.index + m[0].length;
    }
    if (last < source.length) out.push(source.slice(last));
    return out;
  };
  t.date = (iso, options) => {
    const date = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
    // Portuguese would otherwise come out as 15/01/2027; "15 jan. 2027" reads like the English "Jan 15, 2027".
    if (locale === "pt" && !options) {
      return `${date.getUTCDate()} ${date.toLocaleDateString(intl, { month: "short", timeZone: "UTC" })} ${date.getUTCFullYear()}`;
    }
    return date.toLocaleDateString(intl, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC", ...options });
  };
  t.num = (value, options) => value.toLocaleString(intl, options);
  t.locale = locale;
  t.intl = intl;
  return t;
}
