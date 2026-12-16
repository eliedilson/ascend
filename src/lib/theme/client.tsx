"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useTransition, type ReactNode } from "react";
import { setTheme } from "./actions";
import { DEFAULT_THEME, type Theme } from "./config";

type ThemeState = { theme: Theme; pending: boolean; choose: (theme: Theme) => void };

const Context = createContext<ThemeState>({ theme: DEFAULT_THEME, pending: false, choose: () => {} });

/** Holds the theme the server rendered with, and the one just chosen until the server catches up. */
export function ThemeProvider({ theme: fromServer, children }: { theme: Theme; children: ReactNode }) {
  const router = useRouter();
  const [chosen, setChosen] = useState<Theme | null>(null);
  const [pending, start] = useTransition();
  const theme = chosen ?? fromServer;

  // Answers that arrive out of order (two quick choices) cannot leave the page in the older theme.
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme, fromServer]);

  const choose = useCallback(
    (next: Theme) => {
      // The page changes at once; the cookie follows, so the next page is rendered in this theme.
      document.documentElement.dataset.theme = next;
      setChosen(next);
      start(async () => {
        await setTheme(next);
        router.refresh();
      });
    },
    [router],
  );

  const value = useMemo(() => ({ theme, pending, choose }), [theme, pending, choose]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useTheme(): ThemeState {
  return useContext(Context);
}
