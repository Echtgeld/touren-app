import { Repeat } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';

import { BottomSheet, SheetButton, SheetFooter } from '@/components/BottomSheet';
import { RangeSlider } from '@/components/RangeSlider';
import { SportPicker } from '@/components/SportPicker';
import { getSetting, setSetting, type Sport } from '@/lib/db';
import { SWITCH } from '@/lib/platform';
import { useColors } from '@/theme/colors';

const WALK = [2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 25, 30, 35, 40];
const BIKE = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 60, 70, 80, 90, 100, 120, 150];

/** Rundtour vorschlagen: Länge und auf Wunsch viele Gipfel. Die letzte Wahl bleibt gespeichert, zu Fuß und mit dem Rad getrennt. */
export function RoundTripSheet({ visible, start, bike, sports, sport, replaces, onSport, onSearch, onClose }: {
  visible: boolean;
  /** Beschreibung des Startpunkts */
  start: string;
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
        <View style={styles.row}>
          <Repeat size={22} color={c.accent} />
          <Text style={{ flex: 1, fontSize: 17, color: c.text }}>Start und Ziel: {start}</Text>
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

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
