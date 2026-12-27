import { Clock, LocateFixed, type LucideIcon, MapPin, Mountain, Search, X } from 'lucide-react-native';
import { type ReactNode, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { BottomSheet } from '@/components/BottomSheet';
import { CHIP_HEIGHT } from '@/components/Chip';
import { offlinePeaks, type Place, searchPlaces } from '@/lib/placeSearch';
import { useColors } from '@/theme/colors';

export type QuickPlace = { key: string; icon: LucideIcon; name: string; detail: string; onPress: () => void };

type SearchProps = {
  near: [number, number] | null;
  hint?: string;
  /** Schnelle Ziele ohne Tippen, z. B. „Zuhause“, stehen ganz oben */
  quick?: QuickPlace[];
  /** Zuletzt gesuchte Orte, stehen da, bevor man tippt */
  recent?: Place[];
  onClearRecent?: () => void;
  /** Zeile „Mein Standort“ über den zuletzt gesuchten Orten */
  onHere?: () => void;
  onPick: (p: Place) => void;
  /** Steht schon im Suchfeld, z. B. die Adresse, die geändert wird */
  initial?: string;
  /** Suchfeld nicht gleich mit Tastatur öffnen */
  quiet?: boolean;
};

/** Ort (über Photon) oder Gipfel (offline) suchen, beim Planen und als Ziel während der Aufzeichnung */
export function PlaceSheet({ visible, title, onClose, ...search }: SearchProps & { visible: boolean; title: string; onClose: () => void }) {
  return (
    <BottomSheet visible={visible} title={title} onClose={onClose}>
      <PlaceSearch {...search} />
    </BottomSheet>
  );
}

/** Suchfeld mit Treffern, für ein Fenster (BottomSheet) */
export function PlaceSearch({ near, hint, quick = [], recent = [], onClearRecent, onHere, onPick, initial = '', quiet }: SearchProps) {
  const c = useColors();
  const [query, setQuery] = useState(initial);
  const [results, setResults] = useState<Place[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Gipfel sofort aus der eingebauten Liste, Orte etwas verzögert über Photon
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setError(null);
      setSearching(false);
      return;
    }
    const peaks = offlinePeaks(q, near);
    setResults(peaks);
    const ctrl = new AbortController();
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        const places = await searchPlaces(q, near, ctrl.signal);
        const seen = new Set(peaks.map((p) => `${p.name}|${p.lat.toFixed(2)}|${p.lon.toFixed(2)}`));
        setResults([...peaks, ...places.filter((p) => !seen.has(`${p.name}|${p.lat.toFixed(2)}|${p.lon.toFixed(2)}`))]);
        setError(null);
      } catch {
        if (!ctrl.signal.aborted) setError('Orte brauchen Internet. Gipfel werden trotzdem gefunden.');
      } finally {
        if (!ctrl.signal.aborted) setSearching(false);
      }
    }, 400);
    return () => {
      ctrl.abort();
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const row = (key: string, icon: ReactNode, name: string, detail: string, onPress: () => void) => (
    <Pressable key={key} onPress={onPress} style={[styles.result, { borderBottomColor: c.line }]}>
      {icon}
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 15, fontWeight: '600', color: c.text }} numberOfLines={1}>{name}</Text>
        {!!detail && <Text style={{ fontSize: 13, color: c.muted }} numberOfLines={1}>{detail}</Text>}
      </View>
    </Pressable>
  );
  const typing = query.trim().length >= 2;

  return (
      // Mindesthöhe, damit das Fenster beim Tippen nicht springt
      <View style={{ gap: 10, minHeight: 320 }}>
        <View style={[styles.searchBox, { backgroundColor: c.surface2 }]}>
          <Search size={18} color={c.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            autoFocus={!quiet}
            placeholder="Ort, Adresse oder Gipfel"
            placeholderTextColor={c.muted}
            returnKeyType="search"
            autoCorrect={false}
            onSubmitEditing={() => results[0] && onPick(results[0])}
            style={{ flex: 1, fontSize: 17, color: c.text, paddingVertical: 0 }}
          />
          {searching && <ActivityIndicator size="small" color={c.muted} />}
          {query.length > 0 && (
            <Pressable hitSlop={10} accessibilityLabel="Suche löschen" onPress={() => setQuery('')}>
              <X size={18} color={c.muted} />
            </Pressable>
          )}
        </View>
        <View>
          {!typing && quick.map((q) => row(q.key, <q.icon size={18} color={c.accent} />, q.name, q.detail, q.onPress))}
          {(!typing || query === initial) && onHere && row('hier', <LocateFixed size={18} color={c.accent} />, 'Mein Standort', '', onHere)}
          {!typing && recent.length > 0 && (
            <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4, paddingTop: 12, paddingBottom: 4 }}>
              <Text style={{ flex: 1, fontSize: 13, fontWeight: '700', color: c.muted }}>Zuletzt gesucht</Text>
              <Pressable hitSlop={8} onPress={onClearRecent}>
                <Text style={{ fontSize: 13, fontWeight: '600', color: c.danger }}>Löschen</Text>
              </Pressable>
            </View>
          )}
          {!typing && recent.map((r) => row(`z${r.key}`, <Clock size={18} color={c.muted} />, r.name, r.detail, () => onPick(r)))}
          {results.map((r) => row(r.key, r.peak ? <Mountain size={18} color={c.route} /> : <MapPin size={18} color={c.muted} />, r.name, r.detail, () => onPick(r)))}
          {typing && results.length === 0 && !searching && (
            <Text style={{ fontSize: 15, padding: 12, color: c.muted }}>{error ?? 'Nichts gefunden'}</Text>
          )}
          {results.length > 0 && error && <Text style={{ padding: 12, fontSize: 13, color: c.muted }}>{error}</Text>}
        </View>
        {!!hint && <Text style={{ fontSize: 13, color: c.muted, lineHeight: 18 }}>{hint}</Text>}
      </View>
  );
}

const styles = StyleSheet.create({
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, height: CHIP_HEIGHT, borderRadius: CHIP_HEIGHT / 2, paddingHorizontal: 14 },
  result: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
});
