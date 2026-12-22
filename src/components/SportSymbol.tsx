import { Medal } from 'lucide-react-native';

import type { Option } from '@/components/OptionSheet';
import type { Sport } from '@/lib/db';
import { iconFor } from '@/lib/sports';
import { useColors } from '@/theme/colors';

/** Symbol einer Sportart, überall in derselben Farbe und Strichstärke. `icon="alle"` = Alle Sportarten */
export function SportSymbol({ icon, size = 22, color }: { icon: string | undefined; size?: number; /** nur auf festem Untergrund, z. B. weißer Kreis auf einem Vorschaubild */ color?: string }) {
  const c = useColors();
  const Icon = icon === 'alle' ? Medal : iconFor(icon);
  return <Icon size={size} color={color ?? c.text} strokeWidth={2.2} />;
}

/** Sportarten als Zeilen für ein Auswahlfenster */
export const sportOptions = (sports: Sport[]): Option[] => sports.map((s) => ({ id: s.id, label: s.name, icon: <SportSymbol icon={s.icon} /> }));
export const ALL_SPORTS: Option = { id: 'alle', label: 'Alle Sportarten', icon: <SportSymbol icon="alle" /> };
