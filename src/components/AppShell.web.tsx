import { router, usePathname } from 'expo-router';
import { ChartColumn, Footprints, Monitor, RefreshCw, Settings, Signpost, Smartphone } from 'lucide-react-native';
import { type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { VERSION_TEXT } from '@/lib/version';
import { radius, shadow, useColors } from '@/theme/colors';
import { outside, setPhoneView, useLayout } from '@/web/viewMode';

const PAGES = [
  { href: '/profil', label: 'Touren', icon: Footprints, match: /^\/($|profil|tour|verlauf|zuschneiden|film)/ },
  { href: '/planen', label: 'Planen', icon: Signpost, match: /^\/(plan|gipfelkarte)/ },
  { href: '/statistik', label: 'Statistik', icon: ChartColumn, match: /^\/(statistik|gipfel(?!karte)|strecke|vergleich)/ },
  { href: '/einstellungen', label: 'Einstellungen', icon: Settings, match: /^\/einstellungen/ },
  { href: '/abgleich', label: 'Mit Handy abgleichen', icon: RefreshCw, match: /^\/abgleich/ },
] as const;

/** Offene Unterseiten dabei schließen, sonst sammeln sich im Hintergrund Karten an (der Browser erlaubt nur etwa 16) */
function open(href: (typeof PAGES)[number]['href']) {
  // In einem Schritt, damit die Nachfrage beim Planen („noch nicht gespeichert“) den ganzen Wechsel aufhält
  if (router.canDismiss()) router.dismissTo(href);
  else router.navigate(href);
}

/** PC-Ansicht mit Seitenleiste oder Handy-Ansicht im Rahmen, umschaltbar */
export function AppShell({ children }: { children: ReactNode }) {
  const c = useColors();
  const layout = useLayout();
  const path = usePathname();
  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: c.bg }}>
      {layout === 'pc' && (
        <View style={[styles.side, { backgroundColor: c.surface, borderRightColor: c.line }]}>
          <Text style={[styles.brand, { color: c.text }]}>🐝 Summit</Text>
          {PAGES.map(({ href, label, icon: Icon, match }) => {
            const on = match.test(path);
            return (
              <Pressable key={href} accessibilityRole="link" accessibilityState={{ selected: on }} onPress={() => open(href)} style={[styles.item, on && { backgroundColor: c.accentSoft }]}>
                <Icon size={21} color={on ? c.accentText : c.text} />
                <Text style={{ flex: 1, fontSize: 15, fontWeight: on ? '700' : '500', color: on ? c.accentText : c.text }}>{label}</Text>
              </Pressable>
            );
          })}
          <View style={{ flex: 1 }} />
          <Pressable accessibilityRole="button" onPress={() => setPhoneView(true)} style={[styles.item, { backgroundColor: c.surface2 }]}>
            <Smartphone size={21} color={c.text} />
            <Text style={{ fontSize: 15, fontWeight: '600', color: c.text }}>Handy-Ansicht</Text>
          </Pressable>
          <Text style={[styles.version, { color: c.muted }]}>{VERSION_TEXT}</Text>
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0 }}>{children}</View>
      {/* neben dem Handy-Rahmen, deshalb außerhalb von body */}
      {layout === 'rahmen' &&
        createPortal(
          <div style={{ position: 'fixed', top: 20, right: 20 }}>
            <Pressable accessibilityRole="button" onPress={() => setPhoneView(false)} style={[styles.item, { backgroundColor: c.surface }, shadow]}>
              <Monitor size={21} color={c.text} />
              <Text style={{ fontSize: 15, fontWeight: '600', color: c.text }}>PC-Ansicht</Text>
            </Pressable>
          </div>,
          outside,
        )}
    </View>
  );
}

const styles = StyleSheet.create({
  side: { width: 236, padding: 12, gap: 4, borderRightWidth: 1 },
  brand: { fontSize: 22, fontWeight: '800', paddingHorizontal: 12, paddingVertical: 14 },
  version: { fontSize: 12, textAlign: 'center', paddingTop: 6 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 11, borderRadius: radius.m },
});
