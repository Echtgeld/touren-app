import { Redirect } from 'expo-router';

/** Offline-Karten gibt es nur am iPhone. */
export default function Offline() {
  return <Redirect href="/einstellungen" />;
}
