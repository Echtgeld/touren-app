import { FolderHeart, Layers } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Switch } from 'react-native';

import { BottomSheet, CheckBox, SheetButton, SheetFooter, SheetRow } from '@/components/BottomSheet';
import type { Collection } from '@/lib/db';
import { SWITCH } from '@/lib/platform';
import { useColors } from '@/theme/colors';

/** Beschriftung des Knopfs: „Alle Sammlungen“, der Name oder „2 Sammlungen“ */
export function collectionLabel(ids: number[], collections: Collection[]) {
  if (ids.length === 0) return 'Alle Sammlungen';
  return ids.length === 1 ? (collections.find((x) => x.id === ids[0])?.name ?? 'Sammlung') : `${ids.length} Sammlungen`;
}

/** Sammlungen filtern, wie bei den Sportarten mehrere zum Anhaken. Gezeigt werden Touren aus mindestens einer davon, leer = alle. */
export function CollectionFilterSheet({ visible, collections, value, count, onApply, onClose }: {
  visible: boolean;
  collections: Collection[];
  value: number[];
  /** Anzahl Touren für eine Auswahl (für den Knopf unten) */
  count: (ids: number[]) => number;
  onApply: (ids: number[]) => void;
  onClose: () => void;
}) {
  const c = useColors();
  const [sel, setSel] = useState(value);
  useEffect(() => {
    if (visible) setSel(value);
  }, [visible, value]);
  const n = visible ? count(sel) : 0;

  return (
    <BottomSheet
      visible={visible}
      title="Sammlungen"
      onClose={onClose}
      footer={
        <SheetFooter>
          <SheetButton title="Filter zurücksetzen" onPress={() => setSel([])} />
          <SheetButton
            primary
            title={n === 1 ? '1 Tour anzeigen' : `${n} Touren anzeigen`}
            onPress={() => {
              onApply(sel);
              onClose();
            }}
          />
        </SheetFooter>
      }
    >
      <SheetRow
        icon={<Layers size={22} color={c.text} />}
        label="Alle Sammlungen"
        right={<Switch {...SWITCH} value={sel.length === 0} onValueChange={(v) => setSel(v ? [] : collections.slice(0, 1).map((x) => x.id))} trackColor={{ true: c.accent, false: c.line }} />}
      />
      {collections.map((x) => (
        <SheetRow
          key={x.id}
          icon={<FolderHeart size={22} color={c.text} />}
          label={`${x.name} (${x.count})`}
          onPress={() => setSel((s) => (s.includes(x.id) ? s.filter((i) => i !== x.id) : [...s, x.id]))}
          right={<CheckBox on={sel.includes(x.id)} />}
        />
      ))}
    </BottomSheet>
  );
}
