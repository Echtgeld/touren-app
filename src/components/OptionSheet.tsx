import type { ReactNode } from 'react';

import { BottomSheet, SheetRow } from '@/components/BottomSheet';

export type Option = { id: string; label: string; icon?: ReactNode; /** Farbe von Text und Haken, sonst die normale Schriftfarbe */ color?: string };

/** Auswahlliste, die von unten hereinfährt: Antippen wählt aus und schließt */
export function OptionSheet({ visible, title, options, value, onSelect, onClose }: {
  visible: boolean; title: string; options: readonly Option[]; value: string; onSelect: (id: string) => void; onClose: () => void;
}) {
  return (
    <BottomSheet visible={visible} title={title} onClose={onClose}>
      {options.map((o) => (
        <SheetRow key={o.id} icon={o.icon} label={o.label} color={o.color} selected={o.id === value} onPress={() => { onSelect(o.id); onClose(); }} />
      ))}
    </BottomSheet>
  );
}
