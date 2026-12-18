import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { radius, shadow, useColors } from '@/theme/colors';

/**
 * Untere Leiste wie bei Komoot: abgerundete Leiste mit Symbol und Beschriftung,
 * der gewählte Tab steht in einer dunkleren Pille und ist farbig.
 * Die Leiste nimmt ihren eigenen Platz ein, damit nichts auf den Seiten verdeckt wird.
 */
export function FloatingTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ backgroundColor: c.bg, paddingHorizontal: 10, paddingTop: 6, paddingBottom: Math.max(insets.bottom - 6, 8) }}>
      <View style={[styles.bar, { backgroundColor: c.surface, borderColor: c.line }, shadow]}>
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const focused = state.index === index;
          const color = focused ? c.accent : c.text;
          const label = typeof options.title === 'string' ? options.title : route.name;
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={label}
              onPress={() => {
                const e = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!focused && !e.defaultPrevented) navigation.navigate(route.name, route.params);
              }}
              onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
              style={[styles.tab, focused && { backgroundColor: c.bg }]}
            >
              {options.tabBarIcon?.({ focused, color, size: 24 })}
              <Text
                style={{ fontSize: 12, fontWeight: focused ? '700' : '500', color }}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
                allowFontScaling={false}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth, padding: 5 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, paddingVertical: 7, paddingHorizontal: 2, borderRadius: radius.pill },
});
