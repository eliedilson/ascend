"use client";

import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import { rememberLocale } from "./actions";
import type { Locale } from "./config";
import { makeT, type Messages, type T } from "./translate";

const Context = createContext<T>(makeT("en", null));

/** The dictionary is sent from the server only when the language is not English. */
export function I18nProvider({ locale, messages, children }: { locale: Locale; messages: Messages | null; children: ReactNode }) {
  const t = useMemo(() => makeT(locale, messages), [locale, messages]);

  // Once per browser session, tell the account which language this device shows, so that
  // emails and push messages arrive in the same one. Asked again on each page until someone
  // is signed in, because signing in does not reload the app.
  const pathname = usePathname();
  useEffect(() => {
    try {
      if (sessionStorage.getItem("ascend_locale_saved") === locale) return;
    } catch {
      return;
    }
    void rememberLocale(locale).then((signedIn) => {
      if (signedIn) sessionStorage.setItem("ascend_locale_saved", locale);
    });
  }, [locale, pathname]);
  return <Context.Provider value={t}>{children}</Context.Provider>;
}

export function useT(): T {
  return useContext(Context);
}
