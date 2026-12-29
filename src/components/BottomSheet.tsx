import { ArrowLeft, Check, X } from 'lucide-react-native';
import { type ReactNode, type RefObject, useRef } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SheetHandle, useSwipe } from '@/components/SheetHandle';
import { IS_WEB, SCROLLBAR } from '@/lib/platform';
import { Button } from '@/components/ui';
import { radius, useColors } from '@/theme/colors';

const PAD = 20;

/**
 * Fenster, das von unten hereinfährt. Alle Auswahl- und Eingabefenster der App nutzen es,
 * damit Überschrift, Schriftgrößen und Schließen (X oben rechts oder neben das Fenster tippen) überall gleich sind.
 */
export function BottomSheet({ visible, title, onClose, onBack, fixed, children, footer, extra, scrolled }: {
  visible: boolean;
  title: string;
  onClose: () => void;
  /** Unterseite im Fenster: Pfeil vor der Überschrift führt zurück */
  onBack?: () => void;
  /** bleibt über dem scrollbaren Inhalt stehen, z. B. Spaltenköpfe */
  fixed?: ReactNode;
  children: ReactNode;
  /** bleibt unter dem scrollbaren Inhalt stehen, z. B. Knöpfe */
  footer?: ReactNode;
  /** außerhalb des Fensters, z. B. die Leiste „Fertig“ über der Tastatur */
  extra?: ReactNode;
  /** merkt sich die Stelle in der Liste, beim nächsten Öffnen steht sie wieder dort */
  scrolled?: RefObject<number>;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  // Am Kopf nach unten gewischt oder auf den Strich getippt: schließen, wie bei allen Fenstern mit Strich
  const swipe = useSwipe(undefined, onClose);
  const list = useRef<ScrollView>(null);
  const back = useRef(false);
  if (!visible) back.current = false;
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onBack ?? onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Fenster schließen" />
      {/* Die Tastatur schiebt das Fenster hoch */}
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.wrap}>
        <View style={[styles.sheet, { backgroundColor: c.surface, paddingBottom: insets.bottom + 12 }]}>
          <View {...swipe}>
          <SheetHandle label="Schließen" onPress={onClose} />
          <View style={styles.head}>
            {onBack && (
              <Pressable hitSlop={12} onPress={onBack} accessibilityRole="button" accessibilityLabel="Zurück">
                <ArrowLeft size={24} color={c.text} />
              </Pressable>
            )}
            <Text style={[styles.title, { color: c.text }]} numberOfLines={1}>{title}</Text>
            <Pressable hitSlop={12} onPress={onClose} accessibilityRole="button" accessibilityLabel="Schließen">
              <X size={24} color={c.text} />
            </Pressable>
          </View>
          </View>
          {fixed}
          <ScrollView
            ref={list}
            style={styles.scroll}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            scrollEventThrottle={32}
            onScroll={scrolled && ((e) => {
              if (back.current) scrolled.current = e.nativeEvent.contentOffset.y;
            })}
            onContentSizeChange={scrolled && (() => {
              if (back.current) return;
              back.current = true;
              list.current?.scrollTo({ y: scrolled.current, animated: false });
            })}
          >
            {children}
          </ScrollView>
          {footer}
        </View>
      </KeyboardAvoidingView>
      {extra}
    </Modal>
  );
}

/** Zeile in einem Auswahlfenster: Symbol, Text und rechts ein Haken oder ein eigenes Element */
export function SheetRow({ icon, label, color, selected, right, onPress }: {
  icon?: ReactNode; label: string; /** Farbe von Text und Haken */ color?: string; selected?: boolean; right?: ReactNode; onPress?: () => void;
}) {
  const c = useColors();
  return (
    <Pressable style={[styles.row, { borderBottomColor: c.line }]} onPress={onPress} disabled={!onPress}>
      {icon}
      <Text style={{ flex: 1, fontSize: 17, color: color ?? (selected && !right ? c.accentText : c.text), fontWeight: selected ? '700' : '400' }}>{label}</Text>
      {right ?? (selected && <Check size={22} color={color ?? c.accentText} />)}
    </Pressable>
  );
}

/** Kästchen rechts in einer Zeile, wenn mehrere Einträge gewählt werden können */
export function CheckBox({ on }: { on: boolean }) {
  const c = useColors();
  return (
    <View style={[styles.box, { borderColor: on ? c.accent : c.line, backgroundColor: on ? c.accentSoft : 'transparent' }]}>
      {on && <Check size={16} color={c.accentText} strokeWidth={3} />}
    </View>
  );
}

/** Knopfreihe unter der Liste (footer) */
export function SheetFooter({ children }: { children: ReactNode }) {
  return <View style={styles.foot}>{children}</View>;
}

export function SheetButton({ title, primary, disabled, onPress }: { title: string; primary?: boolean; disabled?: boolean; onPress: () => void }) {
  return <Button style={{ flex: 1, paddingHorizontal: 12 }} variant={primary ? 'primary' : 'secondary'} title={title} disabled={disabled} onPress={onPress} />;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  wrap: { maxHeight: '88%' },
  sheet: { flexShrink: 1, borderTopLeftRadius: radius.l, borderTopRightRadius: radius.l, paddingHorizontal: PAD, paddingTop: 2 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 6, marginBottom: 6 },
  title: { flex: 1, fontSize: 22, fontWeight: '800' },
  // Bis zum Fensterrand, damit der Scrollbalken neben dem Inhalt steht. Der Inhalt bleibt bündig mit der Überschrift.
  scroll: { flexGrow: 0, flexShrink: 1, marginHorizontal: -PAD, ...(IS_WEB && ({ scrollbarGutter: 'stable' } as object)) },
  content: { paddingLeft: PAD, paddingRight: PAD - SCROLLBAR },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 50, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  box: { width: 26, height: 26, borderRadius: 7, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  foot: { flexDirection: 'row', gap: 10, paddingTop: 12 },
});
