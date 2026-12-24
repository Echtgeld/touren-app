import { useEffect, useState } from 'react';

import type { Tour } from './db';
import { repeatedRoutes, type RouteGroup } from './sameRoute';

/**
 * Alle mehrfach gefahrenen Strecken. Beim ersten Mal kann der Vergleich vieler Touren kurz dauern,
 * deshalb läuft er erst, wenn die Seite schon zu sehen ist. null = noch nicht fertig.
 */
export function useRepeatedRoutes(tours: Tour[]): RouteGroup[] | null {
  const [groups, setGroups] = useState<RouteGroup[] | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setGroups(repeatedRoutes(tours)), 50);
    return () => clearTimeout(t);
  }, [tours]);
  return groups;
}
