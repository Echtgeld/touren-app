import { Check, ChevronDown, ChevronUp, MapPin, Repeat, Search } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { BottomSheet, SheetButton, SheetFooter } from '@/components/BottomSheet';
import { RangeSlider } from '@/components/RangeSlider';
import { SportPicker } from '@/components/SportPicker';
import { getSetting, setSetting, type Sport } from '@/lib/db';
import { SWITCH } from '@/lib/platform';
import type { LngLat } from '@/lib/routing';
import { radius, useColors } from '@/theme/colors';

const WALK = [2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 25, 30, 35, 40];
const BIKE = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 60, 70, 80, 90, 100, 120, 150];

/** Möglicher Start. Ohne `p` ist es der Standort, `off`: nicht wählbar */
export type RoundStart = { id: string; label: string; detail?: string; p?: LngLat; off?: boolean };

/** Rundtour vorschlagen: Start, Länge und auf Wunsch viele Gipfel. Die letzte Wahl bleibt gespeichert, zu Fuß und mit dem Rad getrennt. */
export function RoundTripSheet({ visible, starts, start, onStart, onPlace, onMap, bike, sports, sport, replaces, onSport, onSearch, onClose }: {
  visible: boolean;
  starts: RoundStart[];
  start: RoundStart;
  onStart: (id: string) => void;
  /** anderen Ort suchen */
  onPlace: () => void;
  /** Start auf der Karte antippen */
  onMap: () => void;
  bike: boolean;
  sports: Sport[];
  sport: string;
  /** Es gibt schon Wegpunkte, die ersetzt werden */
  replaces: boolean;
  onSport: (id: string) => void;
  onSearch: (meters: number, manyPeaks: boolean) => void;
  onClose: () => void;
}) {
  const c = useColors();
  const key = bike ? 'roundKmBike' : 'roundKm';
  const stops = bike ? BIKE : WALK;
  const [kms, setKms] = useState({ roundKm: Number(getSetting('roundKm')) || 10, roundKmBike: Number(getSetting('roundKmBike')) || 30 });
  const [open, setOpen] = useState(false);
  const [peaks, setPeaks] = useState(getSetting('roundPeaks') === '1');
  const km = kms[key];
  return (
    <BottomSheet
      visible={visible}
      title="Rundtour vorschlagen"
      onClose={onClose}
      footer={
        <SheetFooter>
          <SheetButton
            primary
            title="Rundtouren suchen"
            onPress={() => {
              setSetting(key, String(km));
              setSetting('roundPeaks', peaks ? '1' : '0');
              onSearch(km * 1000, peaks);
            }}
          />
        </SheetFooter>
      }
    >
      <View style={{ gap: 14, paddingVertical: 8 }}>
        <View style={{ borderRadius: radius.m, backgroundColor: c.surface2 }}>
          <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={styles.startHead}>
            <Repeat size={20} color={c.accent} />
            <Text style={{ flex: 1, fontSize: 17, fontWeight: '600', color: c.text }} numberOfLines={1}>Start: {start.label}</Text>
            {open ? <ChevronUp size={20} color={c.muted} /> : <ChevronDown size={20} color={c.muted} />}
          </Pressable>
          {open && (
            <>
              {starts.map((x) => (
                <Row key={x.id} label={x.label} detail={x.detail} off={x.off} right={x.id === start.id && <Check size={20} color={c.accentText} />} active={x.id === start.id} onPress={() => { setOpen(false); onStart(x.id); }} />
              ))}
              <Row label="Anderen Ort suchen" right={<Search size={20} color={c.muted} />} onPress={() => { setOpen(false); onPlace(); }} />
              <Row label="Auf der Karte antippen" right={<MapPin size={20} color={c.muted} />} onPress={() => { setOpen(false); onMap(); }} />
            </>
          )}
        </View>
        <SportPicker sports={sports} value={sport} onChange={onSport} />
        <View>
          <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
            <Text style={{ flex: 1, fontSize: 17, fontWeight: '600', color: c.text }}>Distanz</Text>
            <Text style={{ fontSize: 17, fontWeight: '700', color: c.text }}>etwa {km} km</Text>
          </View>
          <RangeSlider single label="Distanz" stops={stops} value={{ min: 0, max: km }} onChange={(v) => setKms((x) => ({ ...x, [key]: v.max ?? km }))} />
        </View>
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 17, fontWeight: '600', color: c.text }}>Viele Gipfel einbinden</Text>
            <Text style={{ fontSize: 13, lineHeight: 18, color: c.muted }}>Führt über so viele Gipfel, wie in die Distanz passen. Dann geht es auch mal auf demselben Weg zurück.</Text>
          </View>
          <Switch {...SWITCH} value={peaks} trackColor={{ true: c.accent }} onValueChange={setPeaks} accessibilityLabel="Viele Gipfel einbinden" />
        </View>
        <Text style={{ fontSize: 13, lineHeight: 18, color: c.muted }}>
          Du bekommst bis zu vier Vorschläge in verschiedene Richtungen und kannst sie auf der Karte durchblättern und weiter anpassen. Die Suche braucht Internet und kann eine Minute dauern.
          {replaces ? ' Deine jetzigen Punkte werden dabei ersetzt, „Zurück“ holt sie wieder.' : ''}
        </Text>
      </View>
    </BottomSheet>
  );
}

function Row({ label, detail, right, off, active, onPress }: { label: string; detail?: string; right: ReactNode; off?: boolean; active?: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable disabled={off} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!active, disabled: !!off }} style={[styles.startRow, { borderTopColor: c.line, opacity: off ? 0.5 : 1 }]}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 17, fontWeight: active ? '700' : '400', color: active ? c.accentText : c.text }} numberOfLines={1}>{label}</Text>
        {detail && <Text style={{ fontSize: 13, color: c.muted }} numberOfLines={1}>{detail}</Text>}
      </View>
      {right}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  startHead: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 44, paddingHorizontal: 14 },
  startRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46, paddingVertical: 6, paddingHorizontal: 14, borderTopWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
