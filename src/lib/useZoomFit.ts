import { useEffect, useRef } from 'react';

/** Karte folgt dem gezoomten Bereich eines Diagramms, sobald er kurz unverändert ist. `fit` zeigt den Bereich oder ohne Bereich alles. */
export function useZoomFit(range: unknown, fit: () => void) {
  const latest = useRef(fit);
  latest.current = fit;
  const moved = useRef(false);
  useEffect(() => {
    if (!range && !moved.current) return;
    const timer = setTimeout(() => {
      moved.current = !!range;
      latest.current();
    }, 250);
    return () => clearTimeout(timer);
  }, [range]);
}
