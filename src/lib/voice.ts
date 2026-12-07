import { getSetting, setSetting } from './db';

/** Sprachbefehle bei der Namenseingabe. Die Wörter sind in den Einstellungen änderbar. */
export type VoiceCommand = 'fertig' | 'loeschen' | 'zurueck' | 'abbrechen' | 'heute';

export const VOICE_COMMANDS: { id: VoiceCommand; word: string; what: string }[] = [
  { id: 'fertig', word: 'fertig', what: 'Name übernehmen' },
  { id: 'loeschen', word: 'löschen', what: 'Alles löschen' },
  { id: 'zurueck', word: 'zurück', what: 'Letztes Wort löschen' },
  { id: 'abbrechen', word: 'abbrechen', what: 'Eingabe abbrechen' },
  { id: 'heute', word: 'heute', what: 'Heutiges Datum einsetzen' },
];

export function getVoiceWords(): Record<VoiceCommand, string> {
  let saved: Partial<Record<VoiceCommand, string>> = {};
  try {
    saved = JSON.parse(getSetting('voiceWords') ?? '{}');
  } catch {
    // ungültig, Standard nehmen
  }
  const out = {} as Record<VoiceCommand, string>;
  for (const c of VOICE_COMMANDS) out[c.id] = (saved[c.id] ?? '').trim() || c.word;
  return out;
}

export function setVoiceWord(id: VoiceCommand, word: string) {
  const all = getVoiceWords();
  all[id] = word.trim() || VOICE_COMMANDS.find((c) => c.id === id)!.word;
  setSetting('voiceWords', JSON.stringify(all));
}

const norm = (w: string) => w.toLowerCase().replace(/[.,!?;:„“"]/g, '').trim();

/**
 * Ein gesprochener Satz wird Wort für Wort auf den bisherigen Text angewendet.
 * Befehlswörter werden ausgeführt, alle anderen Wörter angehängt.
 */
export function applySpeech(text: string, spoken: string, words: Record<VoiceCommand, string>): { text: string; action: 'fertig' | 'abbrechen' | null } {
  const cmd = new Map(Object.entries(words).map(([id, w]) => [norm(w), id as VoiceCommand]));
  let parts = text.trim() ? text.trim().split(/\s+/) : [];
  for (const raw of spoken.trim().split(/\s+/)) {
    if (!raw) continue;
    const c = cmd.get(norm(raw));
    if (c === 'fertig' || c === 'abbrechen') return { text: parts.join(' '), action: c };
    if (c === 'loeschen') parts = [];
    else if (c === 'zurueck') parts.pop();
    else if (c === 'heute') parts.push(new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }));
    else parts.push(raw.replace(/[.,!?;:]$/, ''));
  }
  return { text: parts.join(' '), action: null };
}
