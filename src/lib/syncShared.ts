import type { SyncResult } from './syncDb';

export const SYNC_PORT = 8765;

/** z. B. „3 neue Touren, 1 geändert“ */
export function syncText(r: SyncResult) {
  const parts = [
    r.added ? `${r.added} neue Tour${r.added === 1 ? '' : 'en'}` : '',
    r.updated ? `${r.updated} geändert` : '',
    r.removed ? `${r.removed} gelöscht` : '',
  ].filter(Boolean);
  return parts.length ? parts.join(', ') : 'keine Änderungen bei den Touren';
}
