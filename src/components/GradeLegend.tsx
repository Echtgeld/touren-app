import { ChartLegend } from '@/components/ChartLegend';
import { GRADE_COLORS } from '@/lib/geo';
import { useColors } from '@/theme/colors';

/** Legende zum Höhenprofil: Farbe je Steigung, von flach bis steil */
export function GradeLegend({ size }: { size?: number }) {
  const c = useColors();
  return <ChartLegend mark="flaeche" size={size} items={[{ color: c.elevation, label: '<8 %' }, ...[...GRADE_COLORS].reverse()]} />;
}
