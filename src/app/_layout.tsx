// Hintergrund-Aufgabe für die Aufzeichnung muss beim Start der App registriert werden.
import '@/lib/recorder';

import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

export default function RootLayout() {
  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }} />
    </>
  );
}
