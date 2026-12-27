import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IS_WEB, usePcLayout } from '@/lib/platform';
import { FLOAT_GAP, radius, shadow, useColors } from '@/theme/colors';

/**
 * Untere Leiste wie bei Komoot: abgerundete Leiste mit Symbol und Beschriftung,
 * der gewählte Tab ist grün hinterlegt wie jede Auswahl in der App.
 * Sie schwebt über der Seite, die Seite geht bis zum unteren Rand (wie der Knopf „Kartenansicht“).
 * Seiten lassen unten mit useTabBarSpace() Platz, damit ihre Knöpfe nicht verdeckt werden.
 */
export function FloatingTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  // In der PC-Ansicht übernimmt die Seitenleiste
  if (usePcLayout()) return null;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: FLOAT_GAP, paddingBottom: bottomGap(insets.bottom) }}>
      <View style={[styles.bar, { backgroundColor: c.surface, borderColor: c.line }, shadow]}>
        {state.routes.map((route, index) => {
          // Am PC wird nicht aufgezeichnet
          if (IS_WEB && route.name === 'index') return null;
          const { options } = descriptors[route.key];
          const focused = state.index === index;
          const color = focused ? c.accentText : c.text;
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
              style={[styles.tab, focused && { backgroundColor: c.accentSoft }]}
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

const BAR_HEIGHT = 64;
// etwas tiefer, näher am unteren Rand (Home-Balken bleibt frei)
const bottomGap = (inset: number) => Math.max(inset - 14, 6);

/** Platz, den die schwebende Leiste unten belegt (für Abstände und Knöpfe darüber) */
export function useTabBarSpace() {
  const insets = useSafeAreaInsets();
  return usePcLayout() ? 0 : BAR_HEIGHT + bottomGap(insets.bottom);
}

const styles = StyleSheet.create({
  bar: { height: BAR_HEIGHT, flexDirection: 'row', borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth, padding: 5 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, paddingVertical: 7, paddingHorizontal: 2, borderRadius: radius.pill },
});
