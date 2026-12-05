import { router, useFocusEffect } from 'expo-router';
import { ArchiveRestore, BookOpen, Boxes, Check, Download, Dumbbell, Send, HardDriveDownload, Info, Map as MapIcon, MapPin, Pencil, Plus, ShieldCheck, Trash, X } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, Share, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar, AVATARS } from '@/components/Avatar';
import { Section } from '@/components/Section';
import { Button } from '@/components/ui';
import { exportBackup, importBackup } from '@/lib/backup';
import { addSport, getSetting, hideSport, listSports, setSetting, type Sport, updateSport } from '@/lib/db';
import { GUIDE, SERVICES } from '@/lib/guide';
import { APP_BUILD_DATE, APP_VERSION } from '@/lib/version';
import { placeNamesEnabled, setPlaceNamesEnabled } from '@/lib/places';
import { iconFor, SPORT_ICONS } from '@/lib/sports';
import { radius, useColors } from '@/theme/colors';
import { MAP_TYPES, useMapType } from '@/theme/map';

type Draft = { id: string | null; name: string; icon: string };

export default function SettingsScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { mapType, setMapType } = useMapType();
  const [sports, setSports] = useState<Sport[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [places, setPlaces] = useState(placeNamesEnabled());
  const [profileName, setProfileName] = useState(getSetting('profileName') ?? '');
  const [avatar, setAvatar] = useState(getSetting('profileAvatar') ?? AVATARS[0]);

  async function onRestore() {
    try {
      const r = await importBackup();
      if (r) Alert.alert('Wiederhergestellt', `${r.imported} Touren übernommen${r.skipped ? `, ${r.skipped} waren schon vorhanden` : ''}.`);
      reload();
    } catch (e) {
      Alert.alert('Wiederherstellen fehlgeschlagen', `Die Datei ist keine Touren-Sicherung. (${String(e)})`);
    }
  }

  const reload = useCallback(() => setSports(listSports()), []);
  useFocusEffect(reload);

  function save() {
    if (!draft) return;
    const name = draft.name.trim();
    if (!name) {
      Alert.alert('Name fehlt', 'Bitte gib der Sportart einen Namen.');
      return;
    }
    if (draft.id) updateSport(draft.id, name, draft.icon);
    else addSport(name, draft.icon);
    setDraft(null);
    reload();
  }

  function remove(s: Sport) {
    Alert.alert(`„${s.name}“ entfernen?`, 'Bisherige Touren mit dieser Sportart bleiben erhalten.', [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Entfernen',
        style: 'destructive',
        onPress: () => {
          hideSport(s.id);
          reload();
        },
      },
    ]);
  }

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}>
      <Section
        lead={<Avatar emoji={avatar} size={44} />}
        title={profileName || 'Mein Profil'}
        hint="Name und Profilbild ändern."
      >
        <TextInput
          value={profileName}
          onChangeText={(v) => {
            setProfileName(v);
            setSetting('profileName', v.trim());
          }}
          placeholder="Dein Name"
          placeholderTextColor={c.muted}
          style={[styles.input, { backgroundColor: c.surface2, color: c.text }]}
        />
        <Text style={[styles.label, { color: c.text }]}>Profilbild</Text>
        <View style={styles.iconGrid}>
          {AVATARS.map((e) => (
            <Pressable
              key={e}
              onPress={() => {
                setAvatar(e);
                setSetting('profileAvatar', e);
              }}
              style={[styles.iconPick, { backgroundColor: e === avatar ? c.accent : c.surface2 }]}
            >
              <Text style={{ fontSize: 28 }}>{e}</Text>
            </Pressable>
          ))}
        </View>
      </Section>

      <Section icon={Dumbbell} title="Sportarten" count={sports.length} hint="Sportarten anlegen, umbenennen oder entfernen.">
        {sports.map((s) => {
          const Icon = iconFor(s.icon);
          return (
            <View key={s.id} style={[styles.row, { borderBottomColor: c.line }]}>
              <View style={[styles.iconCircle, { backgroundColor: c.accentSoft }]}>
                <Icon size={20} color={c.accent} />
              </View>
              <Text style={{ flex: 1, fontSize: 16, color: c.text }}>{s.name}</Text>
              <Pressable hitSlop={8} style={styles.iconBtn} onPress={() => setDraft({ id: s.id, name: s.name, icon: s.icon })}>
                <Pencil size={20} color={c.muted} />
              </Pressable>
              <Pressable hitSlop={8} style={styles.iconBtn} onPress={() => remove(s)}>
                <Trash size={20} color={c.danger} />
              </Pressable>
            </View>
          );
        })}
        <Button
          style={{ marginTop: 8 }}
          variant="secondary"
          icon={Plus}
          title="Sportart hinzufügen"
          onPress={() => setDraft({ id: null, name: '', icon: 'walk' })}
        />
      </Section>

      <Section icon={MapIcon} title="Karten" hint={`Kartentyp: ${mapType.label}. Offline-Karten laden.`}>
        <View style={styles.chips}>
          {MAP_TYPES.map((m) => {
            const on = m.id === mapType.id;
            return (
              <Pressable key={m.id} onPress={() => setMapType(m.id)} style={[styles.chip, { backgroundColor: on ? c.accent : c.surface2 }]}>
                <Text style={{ fontSize: 15, fontWeight: '600', color: on ? c.onAccent : c.text }}>{m.label}</Text>
              </Pressable>
            );
          })}
        </View>
        <Button variant="secondary" icon={HardDriveDownload} title="Offline-Karten verwalten" onPress={() => router.push('/offline')} />
      </Section>

      <Section icon={MapPin} title="Ortsnamen" hint={places ? 'An: Ort am Start jeder Tour.' : 'Aus.'}>
        <View style={styles.settingRow}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 16, fontWeight: '600', color: c.text }}>Ortsnamen anzeigen</Text>
            <Text style={{ fontSize: 14, color: c.muted, lineHeight: 20 }}>
              Ermittelt den Ort am Start jeder Tour über Apples Kartendienst. Dafür wird nur der Startpunkt an Apple gesendet.
            </Text>
          </View>
          <Switch
            value={places}
            trackColor={{ true: c.accent }}
            onValueChange={(v) => {
              setPlaces(v);
              setPlaceNamesEnabled(v);
            }}
          />
        </View>
      </Section>

      <Section icon={ShieldCheck} title="Sicherung" hint="Alle Touren in einer Datei sichern oder zurückholen.">
        <Text style={{ fontSize: 14, color: c.muted, lineHeight: 20 }}>
          Speichert alle Touren in einer Datei, z. B. in „Dateien“, auf dem PC oder per AirDrop. Damit kannst du alles auf
          ein neues iPhone übernehmen.
        </Text>
        <Button variant="secondary" icon={Download} title="Sicherung erstellen" onPress={() => exportBackup().catch((e) => Alert.alert('Fehler', String(e)))} />
        <Button variant="secondary" icon={ArchiveRestore} title="Aus Sicherung wiederherstellen" onPress={onRestore} />
      </Section>

      <Section icon={BookOpen} title="Anleitung" hint="Alle Funktionen kurz erklärt, auch zum Weiterschicken.">
        <Button variant="secondary" icon={Send} title="Anleitung teilen (z. B. WhatsApp)" onPress={() => Share.share({ message: GUIDE })} />
        <View style={{ gap: 4 }}>
          {GUIDE.split('\n').map((line, i) => (
            <Text key={i} style={{ fontSize: 15, color: c.text, lineHeight: 21 }}>
              {line.split(/(\*[^*]+\*)/).map((part, k) =>
                part.length > 2 && part.startsWith('*') && part.endsWith('*') ? (
                  <Text key={k} style={{ fontWeight: '700' }}>{part.slice(1, -1)}</Text>
                ) : (
                  part
                ),
              )}
            </Text>
          ))}
        </View>
      </Section>

      <Section icon={Boxes} title="Verwendete Apps und Dienste" count={SERVICES.length} hint="Was die App nutzt und welche Daten dabei fließen.">
        {SERVICES.map((sv) => (
          <View key={sv.name} style={[styles.row, { borderBottomColor: c.line, alignItems: 'flex-start', flexDirection: 'column', gap: 2 }]}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: c.text }}>{sv.name}</Text>
            <Text style={{ fontSize: 14, color: c.text, lineHeight: 20 }}>{sv.what}</Text>
            <Text style={{ fontSize: 13, color: c.muted, lineHeight: 18 }}>Daten: {sv.data}</Text>
          </View>
        ))}
        <Text style={{ fontSize: 13, color: c.muted }}>Alles kostenlos, kein Konto für die App selbst.</Text>
      </Section>

      <Section icon={Info} title="Deine Daten" hint="Alles bleibt auf diesem iPhone.">
        <Text style={{ fontSize: 15, color: c.muted, lineHeight: 21 }}>
          Alle Touren liegen nur auf diesem iPhone. Es gibt kein Konto und keinen Server. Löschst du die App, sind auch die
          Touren weg. Mach deshalb ab und zu eine Sicherung.
        </Text>
        <Text style={{ fontSize: 13, color: c.muted }}>Kartendaten © OpenStreetMap-Mitwirkende</Text>
      </Section>

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 4 }}>
        <Info size={14} color={c.muted} />
        <Text style={{ fontSize: 13, color: c.muted }}>
          Version {APP_VERSION}{APP_BUILD_DATE ? ` · ${APP_BUILD_DATE}` : ''}
        </Text>
      </View>

      <Modal visible={draft != null} transparent animationType="slide" onRequestClose={() => setDraft(null)}>
        <Pressable style={styles.backdrop} onPress={() => setDraft(null)} />
        <View style={[styles.sheet, { backgroundColor: c.surface, paddingBottom: insets.bottom + 16 }]}>
          <View style={styles.sheetHead}>
            <Text style={{ fontSize: 18, fontWeight: '700', color: c.text, flex: 1 }}>
              {draft?.id ? 'Sportart bearbeiten' : 'Neue Sportart'}
            </Text>
            <Pressable hitSlop={8} onPress={() => setDraft(null)}>
              <X size={24} color={c.muted} />
            </Pressable>
          </View>
          <Text style={[styles.label, { color: c.text }]}>Name</Text>
          <TextInput
            value={draft?.name ?? ''}
            onChangeText={(name) => setDraft((d) => (d ? { ...d, name } : d))}
            placeholder="z. B. Gravel"
            placeholderTextColor={c.muted}
            autoFocus
            style={[styles.input, { backgroundColor: c.surface2, color: c.text }]}
          />
          <Text style={[styles.label, { color: c.text }]}>Symbol</Text>
          <View style={styles.iconGrid}>
            {Object.entries(SPORT_ICONS).map(([key, Icon]) => {
              const on = draft?.icon === key;
              return (
                <Pressable
                  key={key}
                  onPress={() => setDraft((d) => (d ? { ...d, icon: key } : d))}
                  style={[styles.iconPick, { backgroundColor: on ? c.accent : c.surface2 }]}
                >
                  <Icon size={24} color={on ? c.onAccent : c.text} />
                </Pressable>
              );
            })}
          </View>
          <Button style={{ marginTop: 16 }} icon={Check} title="Speichern" onPress={save} />
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  iconCircle: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  iconBtn: { padding: 6 },
  settingRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: radius.pill },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { borderTopLeftRadius: radius.l, borderTopRightRadius: radius.l, padding: 16 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  label: { fontSize: 15, fontWeight: '600', marginTop: 14, marginBottom: 6 },
  input: { borderRadius: radius.m, paddingHorizontal: 14, paddingVertical: 12, fontSize: 17 },
  iconGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  iconPick: { width: 52, height: 52, borderRadius: radius.m, alignItems: 'center', justifyContent: 'center' },
});
