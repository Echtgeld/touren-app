import { Buffer } from 'buffer';

/**
 * Sehr kleiner HTTP-Server für den Abgleich. Bekommt `createServer` übergeben
 * (react-native-tcp-socket am iPhone, node:net in den Tests).
 */

// Achtung: Am iPhone (Hermes) liefert Buffer.subarray nur ein einfaches Uint8Array, dessen toString Zahlen statt Text ergibt.
// Für Text deshalb immer Buffer.slice nehmen. In Node und im Browser fällt der Unterschied nicht auf.

export type Socket = {
  on: (event: 'data' | 'error' | 'close', fn: (arg: never) => void) => unknown;
  write: (data: Uint8Array, encoding?: undefined, cb?: (e?: Error | null) => void) => unknown;
  end: () => unknown;
  destroy: () => unknown;
};
export type Server = {
  on: (event: 'error', fn: (e: Error) => void) => unknown;
  listen: (o: { port: number; host: string; reuseAddress?: boolean }, cb?: () => void) => unknown;
  close: () => unknown;
};
export type CreateServer = (fn: (s: Socket) => void) => Server;

export type Request = { method: string; path: string; headers: Record<string, string>; body: Uint8Array };
export type Response = { status: number; type?: string; body?: Uint8Array | string | { size: number; chunks: () => Iterable<Uint8Array> } };

const MAX_HEAD = 16 * 1024;
const MAX_BODY = 300 * 1024 * 1024;
const TEXT: Record<number, string> = { 200: 'OK', 204: 'No Content', 400: 'Bad Request', 403: 'Forbidden', 404: 'Not Found', 409: 'Conflict', 413: 'Payload Too Large', 429: 'Too Many Requests', 500: 'Internal Server Error' };

/** `allow` prüft eine Anfrage schon nach dem Kopf, damit Fremde keine großen Daten schicken können. */
export function serve(createServer: CreateServer, allow: (r: Omit<Request, 'body'>) => Response | null, handle: (r: Request) => Promise<Response>): Server {
  return createServer((socket) => {
    let head: Omit<Request, 'body'> | null = null;
    let parts: Buffer[] = [];
    let size = 0;
    let want = 0;
    let done = false;

    const answer = async (r: Response) => {
      done = true;
      parts = [];
      try {
        await send(socket, r);
        socket.end();
      } catch {
        socket.destroy();
      }
    };

    socket.on('error', () => socket.destroy());
    socket.on('data', ((data: Uint8Array) => {
      if (done) return;
      parts.push(Buffer.from(data));
      size += data.length;
      if (!head) {
        const all = Buffer.concat(parts);
        const end = all.indexOf('\r\n\r\n');
        if (end < 0) {
          if (size > MAX_HEAD) answer({ status: 400 });
          return;
        }
        head = parseHead(all.slice(0, end).toString('latin1'));
        want = Number(head.headers['content-length'] ?? 0);
        const rest = all.slice(end + 4);
        parts = [rest];
        size = rest.length;
        if (head.method === 'OPTIONS') return void answer({ status: 204 });
        const denied = allow(head);
        if (denied) return void answer(denied);
        if (!Number.isFinite(want) || want < 0 || want > MAX_BODY) return void answer({ status: 413 });
      }
      if (size < want) return;
      const body = Buffer.concat(parts).slice(0, want);
      const req = { ...head, body: new Uint8Array(body) };
      done = true;
      handle(req)
        .catch((e): Response => ({ status: 500, body: String(e) }))
        .then(answer);
    }) as (arg: never) => void);
  });
}

function parseHead(text: string): Omit<Request, 'body'> {
  const [first, ...lines] = text.split('\r\n');
  const [method = '', path = ''] = first.split(' ');
  const headers: Record<string, string> = {};
  for (const l of lines) {
    const i = l.indexOf(':');
    if (i > 0) headers[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim();
  }
  return { method, path, headers };
}

async function send(socket: Socket, r: Response) {
  // Jeder Teil wartet, bis der vorige geschrieben ist, damit große Daten nicht den Speicher füllen
  const write = (data: Uint8Array) => new Promise<void>((resolve, reject) => socket.write(data, undefined, (e) => (e ? reject(e) : resolve())));
  const body = typeof r.body === 'string' ? Buffer.from(r.body, 'utf8') : r.body;
  const length = !body ? 0 : body instanceof Uint8Array ? body.length : body.size;
  const head = [
    `HTTP/1.1 ${r.status} ${TEXT[r.status] ?? ''}`,
    `Content-Type: ${r.type ?? 'text/plain; charset=utf-8'}`,
    `Content-Length: ${length}`,
    'Connection: close',
    'Cache-Control: no-store',
    // Die PC-Seite ist eine lokale Datei und damit für den Browser eine fremde Herkunft. Schutz bietet der Code.
    'Access-Control-Allow-Origin: *',
    'Access-Control-Allow-Headers: x-summit-code, content-type',
    'Access-Control-Allow-Methods: GET, POST, OPTIONS',
    'Access-Control-Allow-Private-Network: true',
  ];
  await write(Buffer.from(`${head.join('\r\n')}\r\n\r\n`, 'latin1'));
  if (!body) return;
  if (body instanceof Uint8Array) {
    for (let i = 0; i < body.length; i += CHUNK) await write(body.subarray(i, i + CHUNK));
  } else for (const part of body.chunks()) await write(part);
}

export const CHUNK = 128 * 1024;
