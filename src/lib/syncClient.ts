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
    throw new SyncError(
      'Das iPhone ist nicht erreichbar. Prüfe, ob beide im selben WLAN sind, ob am iPhone „Mit PC abgleichen“ offen ist und ob die Adresse stimmt. Fragt der Browser nach Geräten im lokalen Netzwerk, wähle „Zulassen“.',
    );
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
