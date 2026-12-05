export const MARKER_KINDS = [
  { id: 'aussicht', label: 'Aussicht', emoji: '🏞️' },
  { id: 'einkehr', label: 'Einkehr', emoji: '🍺' },
  { id: 'rast', label: 'Rastplatz', emoji: '🪑' },
  { id: 'wasser', label: 'Wasser', emoji: '💧' },
  { id: 'gipfel', label: 'Gipfel', emoji: '⛰️' },
  { id: 'achtung', label: 'Achtung', emoji: '⚠️' },
  { id: 'sonstiges', label: 'Sonstiges', emoji: '📍' },
] as const;

export const markerEmoji = (kind: string) => MARKER_KINDS.find((k) => k.id === kind)?.emoji ?? '📍';
export const markerLabel = (kind: string) => MARKER_KINDS.find((k) => k.id === kind)?.label ?? 'Markierung';
