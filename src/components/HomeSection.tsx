import { useFocusEffect } from 'expo-router';
import { House, Pencil, Trash } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Text } from 'react-native';

import { HomeSheet } from '@/components/HomeSheet';
import { Section } from '@/components/Section';
import { Button } from '@/components/ui';
import { getHome, setHome } from '@/lib/home';
import { IS_WEB } from '@/lib/platform';
import { useColors } from '@/theme/colors';

/** Einstellungen → Zuhause: Adresse festlegen, ändern oder entfernen */
export function HomeSection() {
  const c = useColors();
  const [home, setHomeState] = useState(getHome);
  const [open, setOpen] = useState(false);
  const reload = useCallback(() => setHomeState(getHome()), []);
  useFocusEffect(reload);
  return (
    <Section icon={House} title="Zuhause" hint={home?.name ?? 'Noch nicht festgelegt.'}>
      <Text style={{ fontSize: 14, color: c.muted, lineHeight: 20 }}>
        {`Damit wählst du dein Zuhause beim ${IS_WEB ? 'Planen' : 'Aufzeichnen und Planen'} mit einem Tipp als Ziel. Die Adresse ist in der Sicherung enthalten und wird zwischen iPhone und PC abgeglichen.`}
      </Text>
      <Button variant="secondary" icon={home ? Pencil : House} title={home ? 'Adresse ändern' : 'Adresse festlegen'} onPress={() => setOpen(true)} />
      {home && <Button variant="secondary" icon={Trash} title="Zuhause entfernen" onPress={() => { setHome(null); reload(); }} />}
      <HomeSheet visible={open} near={home ? [home.lon, home.lat] : null} onClose={() => setOpen(false)} onSaved={() => { setOpen(false); reload(); }} />
    </Section>
  );
}
