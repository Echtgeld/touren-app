import type { ComponentProps, ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { ProfileChart } from '@/components/ProfileChart';
import { type Value, ValueGrid } from '@/components/ui';
import { ZOOM_FOOT_HEIGHT, ZoomFoot } from '@/components/ZoomFoot';
import { floatPanel, shadow, useColors } from '@/theme/colors';

const PAD = 14;
const ROW_GAP = 10;
const HEAD_HEIGHT = 32;
const VALUES_HEIGHT = 40;
const CHART_HEIGHT = 130;
const LEGEND_HEIGHT = 16;

/** Höhe des Fensters der großen Ansicht: bleibt beim Umschalten, Ziehen und Zoomen immer gleich */
export const PROFILE_PANEL_HEIGHT = 2 * PAD + HEAD_HEIGHT + VALUES_HEIGHT + CHART_HEIGHT + LEGEND_HEIGHT + ZOOM_FOOT_HEIGHT + 4 * ROW_GAP;

/** Schwebendes Fenster der großen Ansicht: Diagramm unter der Karte, bei gefahrenen Touren und beim Planen gleich */
export function ProfilePanel({ head, values, legend, zoomText, onReset, ...chart }: {
  /** obere Zeile, z. B. Auswahl und Pfeile */
  head: ReactNode;
  /** vier Werte */
  values: Value[];
  legend: ReactNode;
  /** Beschreibung des gezoomten Bereichs, null = ganze Tour */
  zoomText: string | null;
  onReset: () => void;
} & Omit<ComponentProps<typeof ProfileChart>, 'height'>) {
  const c = useColors();
  return (
    <View style={[styles.panel, { backgroundColor: c.surface }, shadow]}>
      <View style={styles.head}>{head}</View>
      <View style={{ height: VALUES_HEIGHT }}>
        <ValueGrid items={values} columns={4} fixed />
      </View>
      <ProfileChart {...chart} height={CHART_HEIGHT} />
      <View style={styles.legend}>{legend}</View>
      <ZoomFoot text={zoomText} hint="Ziehen zeigt die Stelle, zwei Finger zoomen" onReset={onReset} />
    </View>
  );
}

export const gradeText = (g: number | null) => (g == null ? '–' : `${g.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`);

const styles = StyleSheet.create({
  panel: { ...floatPanel, height: PROFILE_PANEL_HEIGHT, padding: PAD, gap: ROW_GAP },
  head: { height: HEAD_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: 8 },
  legend: { height: LEGEND_HEIGHT, justifyContent: 'center' },
});
