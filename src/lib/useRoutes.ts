import { useEffect, useState } from 'react';

import type { Tour } from './db';
import { repeatedRoutes, type RouteGroup } from './sameRoute';

/**
 * `counts`: nur diese Touren zählen (z. B. die aus dem gewählten Zeitraum), davon mindestens zwei je Strecke.
 * Alle mehrfach gefahrenen Strecken. Beim ersten Mal kann der Vergleich vieler Touren kurz dauern,
 * deshalb läuft er erst, wenn die Seite schon zu sehen ist. null = noch nicht fertig.
 */
export function useRepeatedRoutes(tours: Tour[], counts?: (t: Tour) => boolean): RouteGroup[] | null {
  const [groups, setGroups] = useState<RouteGroup[] | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setGroups(repeatedRoutes(tours, counts)), 50);
    return () => clearTimeout(t);
  }, [tours, counts]);
  return groups;
}
