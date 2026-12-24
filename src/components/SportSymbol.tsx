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

/** Sportarten als Zeilen für ein Auswahlfenster. `picked`: danach wird gerade gefiltert, diese Zeilen sind farbig. */
export const sportOptions = (sports: Sport[], picked?: { ids: string[]; color: string }): Option[] =>
  sports.map((s) => {
    const color = picked?.ids.includes(s.id) ? picked.color : undefined;
    return { id: s.id, label: s.name, color, icon: <SportSymbol icon={s.icon} color={color} /> };
  });
export const ALL_SPORTS: Option = { id: 'alle', label: 'Alle Sportarten', icon: <SportSymbol icon="alle" /> };
