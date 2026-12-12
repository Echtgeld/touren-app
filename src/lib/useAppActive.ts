import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/**
 * true, solange die App im Vordergrund ist.
 * Karten werden nur dann angezeigt: Eine Karte (besonders das Satellitenbild) braucht viel
 * Speicher und Grafik. Liegt sie im Hintergrund weiter offen, beendet iOS die App gern,
 * z. B. wenn die Kamera Speicher braucht – dann bricht die Aufzeichnung ab. Wird die App von
 * iOS im Hintergrund neu gestartet, darf erst recht keine Karte gezeichnet werden.
 */
export function useAppActive() {
  const [active, setActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      // „inactive“ (z. B. Kontrollzentrum) zählt noch als offen, damit die Karte nicht flackert
      if (s === 'active') setActive(true);
      else if (s === 'background') setActive(false);
    });
    return () => sub.remove();
  }, []);
  return active;
}
