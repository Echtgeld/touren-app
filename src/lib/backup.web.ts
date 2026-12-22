import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Alert } from 'react-native';

import { exportMain, isSqlite, openBytes, saveNow, withoutWal } from '@/web/shims/sqlite';
import { write } from '@/web/store';

import { getSetting, listPlans, listTours, mergeBackup, setSetting } from './db';

/** Sicherung als Datei herunterladen. Die App am iPhone kann sie genauso einlesen. */
export async function exportBackup() {
  const target = new File(Paths.cache, `Summit-Sicherung-${new Date().toISOString().slice(0, 10)}.db`);
  target.write(exportMain());
  await Sharing.shareAsync(target.uri);
  setSetting('lastBackup', String(Date.now()));
}

export function daysSinceBackup(): number | null {
  const v = Number(getSetting('lastBackup'));
  return v ? Math.floor((Date.now() - v) / 86_400_000) : null;
}

/** Seite neu laden, damit wiederhergestellte Einstellungen überall gelten */
export async function restartApp() {
  await saveNow();
  window.location.reload();
}

/**
 * Sicherung vom iPhone laden. Ist hier noch nichts gespeichert, wird sie ganz übernommen
 * (mit Sammlungen und Einstellungen), sonst fragt die Seite nach.
 */
export async function importBackup() {
  const res = await DocumentPicker.getDocumentAsync();
  if (res.canceled) return null;
  const bytes = new Uint8Array(await new File(res.assets[0].uri).arrayBuffer());
  if (!isSqlite(bytes)) throw new Error('keine Datenbank');
  const other = openBytes(bytes);
  try {
    if (!other.exec("SELECT 1 FROM sqlite_master WHERE name = 'tours'").length) throw new Error('keine Touren enthalten');
    const empty = !listTours().length && !listPlans().length;
    const mode = empty ? 'alles' : await ask();
    if (!mode) return null;
    if (mode === 'neu') return mergeBackup(other.filename);
  } finally {
    other.close();
  }
  await saveNow(); // offene Änderung abschließen, damit sie die neue Datei nicht überschreibt
  await write('daten', 'touren.db', withoutWal(bytes));
  window.location.reload();
  return null;
}

function ask(): Promise<'alles' | 'neu' | null> {
  return new Promise((resolve) =>
    Alert.alert('Sicherung laden', 'Am PC sind schon Touren oder Planungen gespeichert.', [
      { text: 'Nur Fehlendes ergänzen', onPress: () => resolve('neu') },
      { text: 'Alles am PC ersetzen', style: 'destructive', onPress: () => resolve('alles') },
      { text: 'Abbrechen', style: 'cancel', onPress: () => resolve(null) },
    ]),
  );
}
