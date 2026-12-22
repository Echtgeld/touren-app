import { Text, View } from 'react-native';

import { GUIDE } from '@/lib/guide';
import { useColors } from '@/theme/colors';

/** Kurzanleitung in den Einstellungen: Überschriften abgesetzt, Punkte und Schritte eingerückt */
export function GuideText() {
  const c = useColors();
  return (
    <View style={{ gap: 6 }}>
      {GUIDE.split('\n').filter(Boolean).map((line, i) => {
        const head = line.match(/^(?:🐝 )?\*(.+)\*$/);
        if (head) {
          return (
            <Text key={i} accessibilityRole="header" style={{ fontSize: 17, fontWeight: '700', color: c.text, marginTop: i ? 14 : 0 }}>{head[1]}</Text>
          );
        }
        const [, mark, text] = line.match(/^(•|\d+\.) (.*)$/) ?? [null, '', line];
        return (
          <View key={i} style={{ flexDirection: 'row' }}>
            <Text style={{ width: 22, fontSize: 15, lineHeight: 21, color: c.muted }}>{mark}</Text>
            <Text style={{ flex: 1, fontSize: 15, lineHeight: 21, color: c.text }}>{text}</Text>
          </View>
        );
      })}
    </View>
  );
}
