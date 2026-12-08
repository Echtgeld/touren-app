import { Tabs } from 'expo-router';
import { ChartColumn, Footprints, Route, Settings, Signpost } from 'lucide-react-native';

import { useColors } from '@/theme/colors';

export default function TabLayout() {
  const c = useColors();
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: c.accent,
        tabBarInactiveTintColor: c.muted,
        tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.line },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
        headerStyle: { backgroundColor: c.bg },
        headerTitleAlign: 'left',
        headerTitleStyle: { fontSize: 26, fontWeight: '800', color: c.text },
        headerShadowVisible: false,
        sceneStyle: { backgroundColor: c.bg },
      }}
    >
      <Tabs.Screen
        name="profil"
        options={{ title: 'Touren', tabBarIcon: ({ color }) => <Footprints size={24} color={color as string} /> }}
      />
      <Tabs.Screen
        name="planen"
        options={{ title: 'Planen', tabBarIcon: ({ color }) => <Signpost size={24} color={color as string} /> }}
      />
      <Tabs.Screen
        name="index"
        options={{ title: 'Aufzeichnen', headerShown: false, tabBarIcon: ({ color }) => <Route size={24} color={color as string} /> }}
      />
      <Tabs.Screen
        name="statistik"
        options={{ title: 'Statistik', tabBarIcon: ({ color }) => <ChartColumn size={24} color={color as string} /> }}
      />
      <Tabs.Screen
        name="einstellungen"
        options={{ title: 'Einstellungen', tabBarIcon: ({ color }) => <Settings size={24} color={color as string} /> }}
      />
    </Tabs>
  );
}
