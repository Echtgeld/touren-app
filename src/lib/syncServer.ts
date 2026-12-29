import { Buffer } from 'buffer';
import { File, Paths } from 'expo-file-system';
import TcpSocket from 'react-native-tcp-socket';

import { syncApply, syncStand, syncWrite } from './db';
import { type SyncResult } from './syncDb';
import { CHUNK, type CreateServer, type Request, type Response, serve, type Server } from './syncHttp';
import { SYNC_PORT } from './syncShared';

/**
 * iPhone-Seite des Abgleichs: Solange die Seite „Mit PC abgleichen“ offen ist, wartet die App im WLAN auf den PC.
 * Jede Anfrage braucht den angezeigten Code. Nach zu vielen falschen Versuchen ist Schluss, bis die Seite neu geöffnet wird.
 */

const MAX_WRONG = 10;

const HELLO = '<!doctype html><meta name="viewport" content="width=device-width"><title>Summit</title><p style="font:18px sans-serif;padding:24px">Summit am iPhone ist erreichbar. Starte den Abgleich jetzt in Summit am PC.</p>';

const cacheFile = (name: string) => {
  const f = new File(Paths.cache, name);
  if (f.exists) f.delete();
  return f;
};
const pathOf = (f: File) => decodeURIComponent(f.uri.replace(/^file:\/\//, ''));

export function startSyncServer(code: string, on: { ready: () => void; done: (r: SyncResult) => void; error: (e: string) => void; locked: () => void }): () => void {
  let wrong = 0;
  let server: Server | null = null;
  let stopped = false;

  const allow = (r: Omit<Request, 'body'>): Response | null => {
    // Zum Prüfen der Verbindung direkt im Browser, verrät nichts und braucht keinen Code
    if (r.method === 'GET' && r.path === '/') return { status: 200, type: 'text/html; charset=utf-8', body: HELLO };
    if (!('x-summit-code' in r.headers)) return { status: 403 };
    if (wrong >= MAX_WRONG) return { status: 429 };
    if (r.headers['x-summit-code'] === code) return null;
    wrong++;
    if (wrong >= MAX_WRONG) on.locked();
    return { status: 403 };
  };

  const handle = async (r: Request): Promise<Response> => {
    if (r.method === 'GET' && r.path === '/stand') return { status: 200, type: 'application/json', body: JSON.stringify(syncStand()) };

    if (r.method === 'POST' && r.path === '/holen') {
      const file = cacheFile('abgleich-senden.db');
      syncWrite(pathOf(file), JSON.parse(Buffer.from(r.body).toString('utf8')));
      return {
        status: 200,
        type: 'application/octet-stream',
        body: {
          size: file.size,
          *chunks() {
            const h = file.open();
            try {
              for (let left = file.size; left > 0; ) {
                const part = h.readBytes(Math.min(CHUNK, left));
                if (!part.length) throw new Error('Datei zu kurz');
                left -= part.length;
                yield part;
              }
            } finally {
              h.close();
              file.delete();
            }
          },
        },
      };
    }

    if (r.method === 'POST' && r.path === '/bringen') {
      const file = cacheFile('abgleich-empfangen.db');
      try {
        file.create();
        file.write(r.body);
        const result = syncApply(pathOf(file));
        on.done(result);
        return { status: 200, type: 'application/json', body: JSON.stringify(result) };
      } catch (e) {
        on.error(String(e));
        throw e;
      } finally {
        if (file.exists) file.delete();
      }
    }
    return { status: 404 };
  };

  server = serve(TcpSocket.createServer.bind(TcpSocket) as unknown as CreateServer, allow, handle);
  server.on('error', (e) => on.error(String((e as Error)?.message ?? e)));
  server.listen({ port: SYNC_PORT, host: '0.0.0.0', reuseAddress: true }, () => {
    // Vor dem Start schon wieder beendet: Erst jetzt lässt sich der Server schließen
    if (stopped) server?.close();
    else on.ready();
  });
  return () => {
    stopped = true;
    server?.close();
  };
}
