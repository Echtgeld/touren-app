import { useNavigation } from 'expo-router';
import { Ellipsis } from 'lucide-react-native';
import { useLayoutEffect, useRef } from 'react';
import { Text, View } from 'react-native';

import { CHIP_HEIGHT } from '@/components/Chip';
import { RoundButton } from '@/components/ui';
import { usePcLayout } from '@/lib/platform';
import { SIDE_WIDTH, useColors } from '@/theme/colors';

/**
 * Drei Punkte oben rechts neben dem Titel, öffnen das Filter-Fenster. Sie sehen immer gleich aus, auch mit Filter.
 * `side`: Am PC steht die Liste links neben der Karte, dann sitzen sie über deren rechtem Rand.
 */
export function useFilterButton(title: string, onPress: () => void, side?: boolean) {
  const navigation = useNavigation();
  const c = useColors();
  const inside = usePcLayout() && side;
  const latest = useRef(onPress);
  latest.current = onPress;
  useLayoutEffect(() => {
    const button = <RoundButton icon={Ellipsis} label="Filter" style={{ width: CHIP_HEIGHT, height: CHIP_HEIGHT, borderRadius: CHIP_HEIGHT / 2 }} onPress={() => latest.current()} />;
    navigation.setOptions(inside
      ? {
          headerRight: undefined,
          headerTitle: () => (
            <View style={{ width: SIDE_WIDTH - 32, flexDirection: 'row', alignItems: 'center' }}>
              <Text style={{ flex: 1, fontSize: 26, fontWeight: '800', color: c.text }}>{title}</Text>
              {button}
            </View>
          ),
        }
      : { headerTitle: undefined, headerRight: () => <View style={{ marginRight: 16 }}>{button}</View> });
  }, [navigation, inside, title, c]);
}
