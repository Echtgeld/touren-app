import { Flag, MapPin, Mountain, Search, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { offlinePeaks, type Place, searchPlaces } from '@/lib/placeSearch';
import { radius, useColors } from '@/theme/colors';

/** Ziel suchen (Ort über Photon, Gipfel offline), z. B. während der Aufzeichnung */
export function GoalSheet({ visible, near, hasGoal, onPick, onClose }: {
  visible: boolean;
  near: [number, number] | null;
  hasGoal: boolean;
  onPick: (p: Place) => void;
  onClose: () => void;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Place[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) setQuery('');
  }, [visible]);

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

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.sheet, { backgroundColor: c.surface, paddingBottom: insets.bottom + 12 }]}>
          <View style={[styles.handle, { backgroundColor: c.line }]} />
          <View style={styles.titleRow}>
            <Flag size={20} color={c.accent} />
            <Text style={[styles.title, { color: c.text }]}>{hasGoal ? 'Weiteres Ziel' : 'Ziel eingeben'}</Text>
            <Pressable hitSlop={10} onPress={onClose} accessibilityLabel="Schließen">
              <X size={22} color={c.muted} />
            </Pressable>
          </View>
          <View style={[styles.searchBox, { backgroundColor: c.surface2 }]}>
            <Search size={18} color={c.muted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              autoFocus
              placeholder="Ort, Adresse oder Gipfel"
              placeholderTextColor={c.muted}
              returnKeyType="search"
              autoCorrect={false}
              onSubmitEditing={() => results[0] && onPick(results[0])}
              style={{ flex: 1, fontSize: 16, color: c.text, paddingVertical: 0 }}
            />
            {searching && <ActivityIndicator size="small" color={c.muted} />}
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 320 }}>
            {results.map((r) => (
              <Pressable key={r.key} onPress={() => onPick(r)} style={[styles.result, { borderBottomColor: c.line }]}>
                {r.peak ? <Mountain size={18} color="#8A5A2B" /> : <MapPin size={18} color={c.muted} />}
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, fontWeight: '600', color: c.text }} numberOfLines={1}>{r.name}</Text>
                  {!!r.detail && <Text style={{ fontSize: 13, color: c.muted }} numberOfLines={1}>{r.detail}</Text>}
                </View>
              </Pressable>
            ))}
            {query.trim().length >= 2 && results.length === 0 && !searching && (
              <Text style={{ padding: 12, color: c.muted }}>{error ?? 'Nichts gefunden'}</Text>
            )}
            {results.length > 0 && error && <Text style={{ padding: 12, fontSize: 13, color: c.muted }}>{error}</Text>}
          </ScrollView>
          <Text style={{ fontSize: 13, color: c.muted, lineHeight: 18 }}>
            Tipp: Lange auf die Karte drücken, um einen beliebigen Punkt als Ziel zu wählen.
          </Text>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { borderTopLeftRadius: radius.l, borderTopRightRadius: radius.l, padding: 16, paddingTop: 8, gap: 10 },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontSize: 18, fontWeight: '700' },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, borderRadius: 22, paddingHorizontal: 14 },
  result: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
});
