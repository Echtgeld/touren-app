import type { LucideIcon } from 'lucide-react-native';
import { ChevronRight, Mountain, Route as RouteIcon, TrendingUp } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, type StyleProp, Text, type ViewStyle } from 'react-native';

import { GradeLegend } from '@/components/GradeLegend';
import { PeakPin } from '@/components/PeakLayer';
import { ProfileChart } from '@/components/ProfileChart';
import { Card, SectionTitle, ValueGrid } from '@/components/ui';
import { WayBar } from '@/components/WayBar';
import { km, meters } from '@/lib/format';
import type { WayMix } from '@/lib/routing';
import { useColors } from '@/theme/colors';

// Kacheln mit den Daten einer Tour. Tourseite und Planung nutzen dieselben, damit beide gleich aussehen.

/** Überschrift einer Kachel mit Pfeil, ein Tipp öffnet die große Ansicht mit Karte */
export function CardHead({ title, icon: Icon, onPress }: { title: string; icon: LucideIcon; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={{ top: 12, bottom: 8 }}
      accessibilityRole="button"
      accessibilityHint="Öffnet die große Ansicht mit Karte"
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, opacity: pressed ? 0.6 : 1, marginBottom: 10 })}
    >
      <Icon size={20} color={c.accent} />
      <Text style={{ flex: 1, fontSize: 17, fontWeight: '700', color: c.text }}>{title}</Text>
      <ChevronRight size={20} color={c.muted} />
    </Pressable>
  );
}

type Height = number | null;

/** Kachel „Höhenprofil“ */
export function ElevationCard({ data, grades, stats, cursor, onCursor, onRelease, onHold, onOpen, style }: {
  /** x in Metern, y Höhe */
  data: { x: number; y: Height }[];
  grades: (string | null)[];
  stats: { ascent: Height; descent: Height; max: Height; min: Height };
  cursor: number | null;
  onCursor: (i: number) => void;
  onRelease: () => void;
  onHold: (on: boolean) => void;
  /** große Ansicht öffnen */
  onOpen: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  return (
    <Card style={[{ gap: 14 }, style]}>
      <CardHead title="Höhenprofil" icon={TrendingUp} onPress={onOpen} />
      <ProfileChart
        unit="m"
        color={c.elevation}
        data={data}
        bands={grades}
        cursor={cursor}
        onCursor={onCursor}
        onRelease={onRelease}
        onHold={onHold}
        label={(i) => `${meters(data[i].y)} · ${km(data[i].x)}`}
      />
      <GradeLegend />
      <ValueGrid
        columns={2}
        items={[
          { label: 'Aufstieg', value: meters(stats.ascent) },
          { label: 'Abstieg', value: meters(stats.descent) },
          { label: 'Höchster Punkt', value: meters(stats.max) },
          { label: 'Tiefster Punkt', value: meters(stats.min) },
        ]}
      />
    </Card>
  );
}

/** Kachel „Wegarten“, statt der Balken auch mit eigenem Inhalt */
export function WaysCard({ ways, children, style }: { ways: WayMix | null; children?: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <Card style={[{ gap: 10 }, style]}>
      <SectionTitle icon={RouteIcon}>Wegarten</SectionTitle>
      {ways ? <WayBar ways={ways} /> : children}
    </Card>
  );
}

/** Kachel mit den Gipfeln in der Reihenfolge der Tour */
export function PeaksCard<P extends { id: number; name: string; ele: Height }>({ peaks, note, onPress, style }: { peaks: P[]; /** klein ganz rechts, z. B. die Uhrzeit */ note?: (p: P) => string; onPress?: (p: P) => void; style?: StyleProp<ViewStyle> }) {
  return (
    <Card style={[{ gap: 14 }, style]}>
      <SectionTitle icon={Mountain}>{peaks.length === 1 ? '1 Gipfel' : `${peaks.length} Gipfel`}</SectionTitle>
      {peaks.map((p, i) => (
        <PeakRow key={`${p.id}-${i}`} name={p.name} ele={p.ele} note={note?.(p)} onPress={onPress && (() => onPress(p))} />
      ))}
    </Card>
  );
}

/** Zeile eines Gipfels, überall gleich: braunes Berg-Symbol, Name, rechts die Höhe */
export function PeakRow({ name, ele, note, onPress }: { name: string; ele: Height; note?: string; onPress?: () => void }) {
  const c = useColors();
  return (
    <Pressable disabled={!onPress} onPress={onPress} hitSlop={{ top: 7, bottom: 7 }} accessibilityRole={onPress && 'button'} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <PeakPin />
      <Text style={{ flex: 1, fontSize: 15, color: c.text }} numberOfLines={1}>{name}</Text>
      {ele != null && <Text style={{ fontSize: 15, fontWeight: '700', color: c.text }}>{meters(ele)}</Text>}
      {note != null && <Text style={{ fontSize: 13, color: c.muted }}>{note}</Text>}
    </Pressable>
  );
}
