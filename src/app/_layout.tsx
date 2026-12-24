// Hintergrund-Aufgabe für die Aufzeichnung muss beim Start der App registriert werden.
import '@/lib/recorder';

import { Stack } from 'expo-router';
import { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';

import * as Notifications from 'expo-notifications';

import { AppShell } from '@/components/AppShell';
import { backfillPeaks, fixMountainIcons, recomputeStatsIfNeeded } from '@/lib/db';
import { warmUpPace } from '@/lib/planTime';
import { applyThemeMode } from '@/theme/appearance';
import { useColors } from '@/theme/colors';

applyThemeMode();
// vor dem ersten Zeichnen, damit gleich das richtige Symbol zu sehen ist
fixMountainIcons();

// Hinweise (Stillstand, Akku) auch anzeigen, wenn die App gerade offen ist
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

export default function RootLayout() {
  const c = useColors();
  useEffect(() => {
    recomputeStatsIfNeeded();
    // Gipfel für ältere Touren nachtragen (einmalig), kurz nach dem Start
    const t = setTimeout(() => {
      backfillPeaks();
      warmUpPace();
    }, 1500);
    return () => clearTimeout(t);
  }, []);
  return (
    <AppShell>
      <StatusBar style="auto" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: c.bg },
          headerStyle: { backgroundColor: c.bg },
          headerTintColor: c.accent,
          headerTitleStyle: { color: c.text },
          headerShadowVisible: false,
          // Zurück nur als Pfeil, ohne Text (wie bei Komoot)
          headerBackButtonDisplayMode: 'minimal',
        }}
      />
    </AppShell>
  );
}
