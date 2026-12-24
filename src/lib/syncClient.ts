import { openBytes, saveNow } from '@/web/shims/sqlite';

import { syncApply, syncStand, syncWrite } from './db';
import type { Stand, SyncResult } from './syncDb';
import { SYNC_PORT } from './syncShared';

/** PC-Seite des Abgleichs: holt die Änderungen vom iPhone, liest sie ein und schickt die eigenen zurück. */

export class SyncError extends Error {}

const MESSAGES: Record<number, string> = {
  403: 'Der Code stimmt nicht. Er steht am iPhone unter der Adresse.',
  429: 'Zu viele falsche Codes. Schließe die Seite „Mit PC abgleichen“ am iPhone und öffne sie neu.',
};

/** Warum kam keine Verbindung zustande? */
async function reason(address: string): Promise<string> {
  try {
    const p = await navigator.permissions.query({ name: 'local-network-access' as PermissionName });
    if (p.state === 'denied') return 'Der Browser darf nicht auf Geräte im lokalen Netzwerk zugreifen. Klicke links neben der Adresszeile auf das Symbol und erlaube „Lokales Netzwerk“.';
  } catch {
    // Der Browser kennt diese Berechtigung nicht
  }
  const start = Date.now();
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    // Einfachste Anfrage: klappt auch, wenn das iPhone die eigentliche Anfrage nicht versteht
    await fetch(`http://${address}:${SYNC_PORT}/`, { mode: 'no-cors', signal: ctrl.signal });
    return 'Das iPhone antwortet, versteht die Anfrage aber nicht. Installiere die neueste Version von Summit am iPhone und versuche es noch einmal.';
  } catch {
    if (Date.now() - start < 1500) return `Unter ${address} antwortet ein Gerät, aber Summit wartet dort nicht. Öffne am iPhone „Mit PC abgleichen“, lass die Seite offen und vergleiche die Adresse.`;
    return `Unter ${address} antwortet nichts. Prüfe, ob PC und iPhone im selben WLAN sind (kein Gast-WLAN), ob ein VPN läuft und ob die Adresse stimmt. Am iPhone muss „Mit PC abgleichen“ offen sein.`;
  } finally {
    clearTimeout(t);
  }
}

async function call(address: string, code: string, path: string, body?: Uint8Array | string): Promise<globalThis.Response> {
  const ctrl = new AbortController();
  // Die erste Anfrage soll schnell scheitern, große Übertragungen dürfen dauern
  const t = setTimeout(() => ctrl.abort(), path === '/stand' ? 20_000 : 15 * 60_000);
  let res: globalThis.Response;
  try {
    res = await fetch(`http://${address}:${SYNC_PORT}${path}`, {
      method: body == null ? 'GET' : 'POST',
      headers: { 'x-summit-code': code },
      body: body as BodyInit | undefined,
      signal: ctrl.signal,
    });
  } catch {
    if (path !== '/stand') throw new SyncError('Die Verbindung zum iPhone ist abgebrochen. Lass „Mit PC abgleichen“ am iPhone offen und versuche es noch einmal.');
    throw new SyncError(await reason(address));
  } finally {
    clearTimeout(t);
  }
  if (!res.ok) throw new SyncError(MESSAGES[res.status] ?? `Das iPhone meldet einen Fehler: ${(await res.text()) || res.status}`);
  return res;
}

export async function syncNow(address: string, code: string, onStep: (text: string) => void): Promise<{ here: SyncResult; phone: SyncResult }> {
  onStep('Verbinde mit dem iPhone …');
  const phoneStand = (await (await call(address, code, '/stand')).json()) as Stand;

  onStep('Hole Touren vom iPhone …');
  const incoming = new Uint8Array(await (await call(address, code, '/holen', JSON.stringify(syncStand()))).arrayBuffer());

  onStep('Übernehme Änderungen …');
  await new Promise((r) => setTimeout(r, 30)); // Text noch anzeigen
  // Eigene Änderungen zuerst zusammenstellen, damit nichts gerade Geholtes wieder zurückgeht
  const out = openBytes(new Uint8Array());
  let outgoing: Uint8Array;
  try {
    syncWrite(out.filename, phoneStand);
    outgoing = out.export();
  } finally {
    out.close();
  }
  const inc = openBytes(incoming);
  let here: SyncResult;
  try {
    here = syncApply(inc.filename);
  } finally {
    inc.close();
  }
  await saveNow();

  onStep('Schicke Änderungen ans iPhone …');
  const phone = (await (await call(address, code, '/bringen', outgoing)).json()) as SyncResult;
  return { here, phone };
}
