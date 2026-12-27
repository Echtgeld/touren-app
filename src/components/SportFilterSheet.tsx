import { useEffect, useState } from 'react';
import { Switch } from 'react-native';

import { BottomSheet, CheckBox, SheetButton, SheetFooter, SheetRow } from '@/components/BottomSheet';
import { ALL_SPORTS, sportOptions } from '@/components/SportSymbol';
import type { Sport } from '@/lib/db';
import { SWITCH } from '@/lib/platform';
import { useColors } from '@/theme/colors';

/**
 * Sportarten-Filter wie bei Komoot: „Alle Sportarten“ als Schalter, darunter jede Sportart zum Anhaken.
 * Leere Auswahl = alle. Unten „Filter zurücksetzen“ und „N Touren anzeigen“ (übernimmt die Auswahl).
 */
export function SportFilterSheet({ visible, sports, value, plans, count, onApply, onClose }: {
  visible: boolean;
  sports: Sport[];
  /** gewählte Sportarten, leer = alle */
  value: string[];
  /** zählt Planungen statt Touren */
  plans?: boolean;
  /** Anzahl Touren für eine Auswahl (für den Knopf unten) */
  count: (sel: string[]) => number;
  onApply: (sel: string[]) => void;
  onClose: () => void;
}) {
  const c = useColors();
  const [sel, setSel] = useState<string[]>(value);
  useEffect(() => {
    if (visible) setSel(value);
  }, [visible, value]);

  const all = sel.length === 0;
  const isOn = (id: string) => all || sel.includes(id);
  function toggle(id: string) {
    const current = all ? sports.map((s) => s.id) : sel;
    const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
    // alle angehakt = „Alle Sportarten“; keine angehakt geht nicht, dann bleibt die angetippte allein
    if (next.length === 0) return setSel([id]);
    setSel(next.length === sports.length ? [] : next);
  }
  const n = count(sel);

  return (
    <BottomSheet
      visible={visible}
      title="Sportarten"
      onClose={onClose}
      footer={
        <SheetFooter>
          <SheetButton title="Filter zurücksetzen" onPress={() => setSel([])} />
          <SheetButton
            primary
            title={`${n} ${plans ? (n === 1 ? 'Planung' : 'Planungen') : n === 1 ? 'Tour' : 'Touren'} anzeigen`}
            onPress={() => {
              onApply(sel);
              onClose();
            }}
          />
        </SheetFooter>
      }
    >
      <SheetRow
        icon={ALL_SPORTS.icon}
        label={ALL_SPORTS.label}
        right={
          <Switch {...SWITCH}
            value={all}
            onValueChange={(v) => setSel(v ? [] : sports.slice(0, 1).map((s) => s.id))}
            trackColor={{ true: c.accent, false: c.line }}
          />
        }
      />
      {sportOptions(sports, { ids: sel, color: c.accentText }).map((s) => {
        const on = isOn(s.id);
        return (
          <SheetRow
            key={s.id}
            icon={s.icon}
            label={s.label}
            color={s.color}
            onPress={() => toggle(s.id)}
            right={<CheckBox on={on} />}
          />
        );
      })}
    </BottomSheet>
  );
}
