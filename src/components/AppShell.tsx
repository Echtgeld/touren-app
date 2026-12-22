import type { ReactNode } from 'react';

/** Rahmen um die ganze App. Am iPhone leer, am PC mit Seitenleiste (AppShell.web.tsx). */
export function AppShell({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
