import { reloadAppAsync } from 'expo';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as SQLite from 'expo-sqlite';

import { checkpoint, DB_NAME, getSetting, mergeBackup, setSetting } from './db';

const dbFile = () => {
  const dir: string = SQLite.defaultDatabaseDirectory;
  return new File(dir.startsWith('file://') ? dir : `file://${dir}`, DB_NAME);
};

/** Komplette Sicherung aller Touren als eine Datei, z. B. in „Dateien“ oder per AirDrop speichern. */
export async function exportBackup() {
  checkpoint();
  const date = new Date().toISOString().slice(0, 10);
  const target = new File(Paths.cache, `Summit-Sicherung-${date}.db`);
  if (target.exists) target.delete();
  dbFile().copy(target);
  await Sharing.shareAsync(target.uri, { dialogTitle: 'Sicherung speichern', UTI: 'public.database' });
  setSetting('lastBackup', String(Date.now()));
}

/** Tage seit der letzten Sicherung (null = noch nie) */
export function daysSinceBackup(): number | null {
  const v = Number(getSetting('lastBackup'));
  return v ? Math.floor((Date.now() - v) / 86_400_000) : null;
}

/** App neu laden, damit wiederhergestellte Einstellungen überall gelten */
export const restartApp = () => reloadAppAsync();

/** Fehlendes aus einer Sicherungsdatei übernehmen, Vorhandenes bleibt unverändert. */
export async function importBackup() {
  const res = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
  if (res.canceled) return null;
  const picked = new File(res.assets[0].uri);
  const copy = new File(Paths.cache, 'wiederherstellen.db');
  if (copy.exists) copy.delete();
  picked.copy(copy);
  const path = decodeURIComponent(copy.uri.replace(/^file:\/\//, ''));
  return mergeBackup(path);
}
