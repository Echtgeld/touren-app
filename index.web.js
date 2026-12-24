// Am PC müssen Datenbank und Karte geladen sein, bevor die Seiten der App starten.
import '@expo/metro-runtime';

import { boot } from './src/web/boot';

boot().then((ok) => {
  if (ok) require('expo-router/entry');
});
