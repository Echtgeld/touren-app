import type { SqlJsStatic } from 'sql.js';
import { Alert } from 'react-native';

import './setup';
import { startFolder } from './folder';
import { applyViewMode } from './viewMode';
import { loadFiles } from './shims/fileSystem';
import { initSqlite, onSaveError } from './shims/sqlite';
import { read } from './store';

declare global {
  interface Window {
    initSqlJs: (o: { wasmBinary: Uint8Array }) => Promise<SqlJsStatic>;
    summitSqlWasm: string;
  }
}

/** Nur ein Fenster darf die Daten bearbeiten, sonst überschreiben sich zwei offene Fenster gegenseitig. */
function onlyWindow(): Promise<boolean> {
  if (!navigator.locks) return Promise.resolve(true);
  return new Promise((resolve) => {
    const ctrl = new AbortController();
    // Beim Neuladen kann das alte Fenster die Sperre noch kurz halten
    const t = setTimeout(() => ctrl.abort(), 2000);
    navigator.locks
      .request('summit-daten', { signal: ctrl.signal }, () => {
        clearTimeout(t);
        resolve(true);
        return new Promise(() => {}); // bis das Fenster geschlossen wird
      })
      .catch(() => resolve(false));
  });
}

/** Browser-Speicher und SQLite laden, bevor die App startet. false = Start nicht möglich. */
export async function boot(): Promise<boolean> {
  const info = document.getElementById('start');
  applyViewMode();
  try {
    if (!(await onlyWindow())) {
      if (info) info.textContent = 'Summit ist schon in einem anderen Fenster offen. Schließe es und lade diese Seite neu.';
      return false;
    }
    const wasm = Uint8Array.from(atob(window.summitSqlWasm), (ch) => ch.charCodeAt(0));
    const [sql, saved] = await Promise.all([window.initSqlJs({ wasmBinary: wasm }), read<Uint8Array>('daten', 'touren.db'), loadFiles()]);
    initSqlite(sql, saved);
    onSaveError((e) => Alert.alert('Speichern fehlgeschlagen', `Der Browser konnte die Änderung nicht speichern. Mach zur Sicherheit eine Sicherung (Einstellungen).\n${String(e)}`));
    navigator.storage?.persist?.().catch(() => {});
    await startFolder(saved);
    info?.remove();
    return true;
  } catch (e) {
    if (info) info.textContent = `Summit konnte nicht starten: ${String(e)}`;
    return false;
  }
}
