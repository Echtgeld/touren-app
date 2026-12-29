import { useFocusEffect } from 'expo-router';
import { House, Pencil, Trash } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Alert, Text, View } from 'react-native';

import { HomeSheet } from '@/components/HomeSheet';
import { Button } from '@/components/ui';
import { getHome, setHome } from '@/lib/home';
import { IS_WEB } from '@/lib/platform';
import { useColors } from '@/theme/colors';

/** Einstellungen → Profil: Zuhause festlegen, ändern oder entfernen */
export function HomeSection() {
  const c = useColors();
  const [home, setHomeState] = useState(getHome);
  const [open, setOpen] = useState(false);
  const reload = useCallback(() => setHomeState(getHome()), []);
  useFocusEffect(reload);
  const remove = () =>
    Alert.alert('Zuhause entfernen?', home?.name, [
      { text: 'Abbrechen', style: 'cancel' },
      { text: 'Entfernen', style: 'destructive', onPress: () => { setHome(null); reload(); } },
    ]);
  return (
    <View style={{ gap: 12 }}>
      <Text style={{ fontSize: 17, color: home ? c.text : c.muted }}>{home?.name ?? 'Noch nicht festgelegt'}</Text>
      <Text style={{ fontSize: 13, color: c.muted, lineHeight: 18 }}>
        {`Mit einem Tipp ${IS_WEB ? '' : 'beim Aufzeichnen das Ziel, '}beim Planen Start oder Ziel, auch für eine Rundtour. Steht auch in der Sicherung und im Abgleich zwischen iPhone und PC.`}
      </Text>
      <Button variant="secondary" icon={home ? Pencil : House} title={home ? 'Adresse ändern' : 'Adresse festlegen'} onPress={() => setOpen(true)} />
      {home && <Button variant="secondary" icon={Trash} title="Zuhause entfernen" onPress={remove} />}
      <HomeSheet visible={open} near={home ? [home.lon, home.lat] : null} onClose={() => setOpen(false)} onSaved={() => { setOpen(false); reload(); }} />
    </View>
  );
}
