import { Redirect } from 'expo-router';

/** Am PC gibt es kein Aufzeichnen, die Seite startet mit den Touren. */
export default function Start() {
  return <Redirect href="/profil" />;
}
