// Hintergrund-Aufgabe für die Aufzeichnung muss beim Start der App registriert werden.
import '@/lib/recorder';

import { Stack } from 'expo-router';
import { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';

import { recomputeStatsIfNeeded } from '@/lib/db';
import { useColors } from '@/theme/colors';

export default function RootLayout() {
  const c = useColors();
  useEffect(() => {
    recomputeStatsIfNeeded();
  }, []);
  return (
    <>
      <StatusBar style="auto" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: c.bg },
          headerStyle: { backgroundColor: c.bg },
          headerTintColor: c.accent,
          headerTitleStyle: { color: c.text },
          headerShadowVisible: false,
        }}
      />
    </>
  );
}
