import { router, useFocusEffect } from 'expo-router';
import { ShieldAlert } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar, AVATARS } from '@/components/Avatar';
import { ToursOverview } from '@/components/ToursOverview';
import { daysSinceBackup } from '@/lib/backup';
import { getSetting, listTours, type Tour } from '@/lib/db';
import { IS_WEB } from '@/lib/platform';
import { radius, useColors } from '@/theme/colors';

export default function ProfileScreen() {
  const c = useColors();
  const [tours, setTours] = useState<Tour[]>([]);
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState(AVATARS[0]);
  const [backupDays, setBackupDays] = useState<number | null>(null);

  const refresh = useCallback(() => {
    setTours(listTours());
    setName(getSetting('profileName') ?? '');
    setAvatar(getSetting('profileAvatar') ?? AVATARS[0]);
    setBackupDays(daysSinceBackup());
  }, []);
  useFocusEffect(refresh);

  // Am PC liegen die Touren durch den Abgleich ohnehin auch auf dem iPhone
  const needBackup = !IS_WEB && tours.length >= 3 && (backupDays == null || backupDays > 30);

  const header = (count: { text: string; filtered: boolean }) => (
    <View style={{ gap: 16, marginBottom: 4 }}>
      <View style={styles.top}>
        <Avatar emoji={avatar} size={52} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 22, fontWeight: '800', color: c.text }} numberOfLines={1}>{name || 'Mein Profil'}</Text>
          <Text style={{ fontSize: 15, color: count.filtered ? c.accentText : c.muted }} numberOfLines={1}>{count.text}</Text>
        </View>
      </View>
      {needBackup && (
        <Pressable onPress={() => router.navigate('/einstellungen')} style={[styles.banner, { backgroundColor: c.accentSoft }]}>
          <ShieldAlert size={20} color={c.accentText} />
          <Text style={{ flex: 1, color: c.accentText, fontSize: 15, lineHeight: 19 }}>
            {backupDays == null ? 'Du hast noch nie eine Sicherung gemacht.' : `Deine letzte Sicherung ist ${backupDays} Tage alt.`} Tippe hier, um in den Einstellungen eine zu erstellen.
          </Text>
        </Pressable>
      )}
    </View>
  );

  return <ToursOverview header={header} onChanged={refresh} />;
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.card },
});
