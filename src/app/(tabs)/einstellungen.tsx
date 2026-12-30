import { router, useFocusEffect } from 'expo-router';
import { ArchiveRestore, BookOpen, ChevronDown, ChevronUp, Boxes, Check, Download, Dumbbell, FolderHeart, ImagePlus, Route, Send, SunMoon, HardDriveDownload, Info, Map as MapIcon, Pencil, Plus, RefreshCw, ShieldCheck, Trash } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, Share, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { Chip } from '@/components/Chip';
import { useTabBarSpace } from '@/components/FloatingTabBar';
import { Avatar, AVATARS } from '@/components/Avatar';
import { ColorSwitches } from '@/components/ColorSwitches';
import { DefaultRow } from '@/components/DefaultRow';
import { DefaultsSection } from '@/components/DefaultsSection';
import { PlanTimeSection } from '@/components/PlanTimeSection';
import { HomeSection } from '@/components/HomeSection';
import { FolderSection } from '@/components/FolderSection';
import { GuideText } from '@/components/GuideText';
import { VoiceSection } from '@/components/VoiceSection';
import { RecordingSettings } from '@/components/RecordingSettings';
import { SameRouteSection } from '@/components/SameRouteSection';
import { Section } from '@/components/Section';
import { Button, Segmented } from '@/components/ui';
import { daysSinceBackup, exportBackup, importBackup, restartApp } from '@/lib/backup';
import { pickAvatarPhoto } from '@/lib/avatarPhoto';
import { getThemeMode, setThemeMode, type ThemeMode } from '@/theme/appearance';
import { addSport, type Collection, deleteCollection, getRecordingState, getSetting, hideSport, listCollections, renameCollection, reorderSports, setSetting, type Sport, tourSports, trashItems, updateSport } from '@/lib/db';
import { PEAK_RANGES } from '@/lib/defaults';
import { GUIDE, SERVICES } from '@/lib/guide';
import { VERSION_TEXT } from '@/lib/version';
import { placeNamesEnabled, setPlaceNamesEnabled } from '@/lib/places';
import { IS_WEB, PAGE, SWITCH } from '@/lib/platform';
import { NameDialog } from '@/components/NameDialog';
import { BottomSheet } from '@/components/BottomSheet';
import { SportSymbol } from '@/components/SportSymbol';
import { SPORT_ICONS } from '@/lib/sports';
import { radius, useColors } from '@/theme/colors';
import { MAP_TYPES, useMapType } from '@/theme/map';

const THEMES = ['Automatisch', 'Hell', 'Dunkel'] as const;

type Draft = { id: string | null; name: string; icon: string };

export default function SettingsScreen() {
  const c = useColors();
  const barSpace = useTabBarSpace();
  const { mapType, setMapType } = useMapType();
  const [sports, setSports] = useState<Sport[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [places, setPlaces] = useState(placeNamesEnabled());
  const [profileName, setProfileName] = useState(getSetting('profileName') ?? '');
  const [avatar, setAvatar] = useState(getSetting('profileAvatar') ?? AVATARS[0]);
  const moveSport = (i: number, dir: -1 | 1) => {
    const ids = sports.map((x) => x.id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    reorderSports(ids);
    setSports(tourSports());
  };
  const [goalYear, setGoalYear] = useState(getSetting('goalYear') ?? '');
  const [goalWeek, setGoalWeek] = useState(getSetting('goalWeek') ?? '');
  const [theme, setTheme] = useState<ThemeMode>(getThemeMode());
  const [backupDays, setBackupDays] = useState(daysSinceBackup());

  function goalRow(label: string, value: string, onChange: (v: string) => void) {
    return (
      <View style={styles.settingRow}>
        <Text style={{ flex: 1, fontSize: 17, fontWeight: '600', color: c.text }}>{label}</Text>
        <TextInput
          value={value}
          onChangeText={(v) => onChange(v.replace(/[^0-9]/g, ''))}
          keyboardType="number-pad"
          placeholder="–"
          placeholderTextColor={c.muted}
          style={[styles.input, { backgroundColor: c.surface2, color: c.text, width: 100, textAlign: 'right' }]}
        />
        <Text style={{ fontSize: 15, color: c.muted }}>km</Text>
      </View>
    );
  }

  async function onRestore() {
    // Danach startet die App neu, das würde die Aufzeichnung unterbrechen. Am PC wird nie aufgezeichnet,
    // eine Sicherung vom iPhone kann den Vermerk aber mitbringen.
    if (!IS_WEB && getRecordingState()) return Alert.alert('Gerade nicht möglich', 'Beende zuerst die laufende Aufzeichnung.');
    try {
      const r = await importBackup();
      if (!r) return;
      const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
      const text = [
        `Übernommen: ${n(r.imported, 'Tour', 'Touren')}, ${n(r.plans, 'Planung', 'Planungen')}, ${n(r.collections, 'Sammlung', 'Sammlungen')}.`,
        r.skipped ? `Schon vorhanden: ${n(r.skipped, 'Tour', 'Touren')}.` : '',
        r.settings ? 'Auch Einstellungen wurden übernommen. Summit startet dafür jetzt neu.' : '',
      ];
      Alert.alert('Wiederhergestellt', text.filter(Boolean).join('\n'), [{ text: 'OK', onPress: () => { if (r.settings) restartApp(); } }]);
      reload();
    } catch (e) {
      Alert.alert('Wiederherstellen fehlgeschlagen', `Die Datei ist keine Touren-Sicherung. (${String(e)})`);
    }
  }

  const [trash, setTrash] = useState(0);
  const [cols, setCols] = useState<Collection[]>([]);
  const [colName, setColName] = useState<Collection | null>(null);
  const reload = useCallback(() => {
    setSports(tourSports());
    setCols(listCollections());
    setTrash(trashItems().length);
  }, []);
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
    <ScrollView style={{ backgroundColor: c.bg }} automaticallyAdjustKeyboardInsets keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" contentContainerStyle={[{ padding: 16, gap: 12, paddingBottom: barSpace + 24 }, PAGE]}>
      <GroupTitle first>Du</GroupTitle>
      <Section
        lead={<Avatar emoji={avatar} size={44} />}
        title={profileName || 'Mein Profil'}
        hint="Name, Profilbild, Zuhause und Ziele."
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
              style={[styles.iconPick, { backgroundColor: e === avatar ? c.accentSoft : c.surface2, borderColor: e === avatar ? c.accent : 'transparent' }]}
            >
              <Text style={{ fontSize: 28 }}>{e}</Text>
            </Pressable>
          ))}
        </View>
        <Button
          variant="secondary"
          icon={ImagePlus}
          title="Eigenes Foto wählen"
          onPress={async () => {
            try {
              const uri = await pickAvatarPhoto();
              if (uri) {
                setAvatar(uri);
                setSetting('profileAvatar', uri);
              }
            } catch (e) {
              Alert.alert('Foto konnte nicht übernommen werden', String(e));
            }
          }}
        />
        <SubTitle>Zuhause</SubTitle>
        <HomeSection />
        <SubTitle>Ziele</SubTitle>
        {goalRow('Jahresziel', goalYear, (v) => {
          setGoalYear(v);
          setSetting('goalYear', v);
        })}
        {goalRow('Wochenziel', goalWeek, (v) => {
          setGoalWeek(v);
          setSetting('goalWeek', v);
        })}
        <Text style={{ fontSize: 13, color: c.muted }}>In Kilometern, alle Sportarten zusammen. Der Fortschritt steht in der Statistik.</Text>
      </Section>

      <Section icon={Dumbbell} title="Sportarten" count={sports.length} hint="Anlegen, umbenennen, sortieren oder entfernen.">
        <Text style={{ fontSize: 13, color: c.muted, lineHeight: 18 }}>Die Reihenfolge gilt überall, wo du eine Sportart auswählst.</Text>
        {sports.map((s, i) => {
          return (
            <View key={s.id} style={[styles.row, { borderBottomColor: c.line }]}>
              <SportSymbol icon={s.icon} />
              <Text style={{ flex: 1, fontSize: 17, color: c.text }}>{s.name}</Text>
              <Pressable hitSlop={6} style={styles.iconBtn} disabled={i === 0} onPress={() => moveSport(i, -1)} accessibilityLabel="nach oben">
                <ChevronUp size={20} color={i === 0 ? c.line : c.muted} />
              </Pressable>
              <Pressable hitSlop={6} style={styles.iconBtn} disabled={i === sports.length - 1} onPress={() => moveSport(i, 1)} accessibilityLabel="nach unten">
                <ChevronDown size={20} color={i === sports.length - 1 ? c.line : c.muted} />
              </Pressable>
              <Pressable hitSlop={8} style={styles.iconBtn} onPress={() => setDraft({ id: s.id, name: s.name, icon: s.icon })}>
                <Pencil size={20} color={c.muted} />
              </Pressable>
              <Pressable hitSlop={8} style={styles.iconBtn} onPress={() => remove(s)}>
                <Trash size={20} color={c.danger} />
              </Pressable>
            </View>
          );
        })}
        <View style={[styles.row, { borderBottomColor: c.line }]}>
          <SportSymbol icon="car" />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontSize: 17, color: c.text }}>Fahrt</Text>
            <Text style={{ fontSize: 13, color: c.muted, lineHeight: 18 }}>Für Bus und Auto, zählt nirgends mit. Bei den Touren über die drei Punkte → Fahrten zeigen.</Text>
          </View>
        </View>
        <Button
          style={{ marginTop: 8 }}
          variant="secondary"
          icon={Plus}
          title="Sportart hinzufügen"
          onPress={() => setDraft({ id: null, name: '', icon: 'walk' })}
        />
      </Section>

      <Section icon={FolderHeart} title="Sammlungen" count={cols.length} hint="Neue legst du bei einer Tour an.">
        {cols.length === 0 && <Text style={{ fontSize: 13, color: c.muted }}>Noch keine Sammlungen.</Text>}
        {cols.map((x) => (
          <View key={x.id} style={[styles.row, { borderBottomColor: c.line }]}>
            <Text style={{ flex: 1, fontSize: 17, color: c.text }}>{x.name} <Text style={{ color: c.muted }}>({x.count})</Text></Text>
            <Pressable
              hitSlop={8}
              style={styles.iconBtn}
              onPress={() => setColName(x)}
            >
              <Pencil size={20} color={c.muted} />
            </Pressable>
            <Pressable
              hitSlop={8}
              style={styles.iconBtn}
              onPress={() =>
                Alert.alert(`„${x.name}“ löschen?`, 'Die Touren selbst bleiben erhalten.', [
                  { text: 'Abbrechen', style: 'cancel' },
                  { text: 'Löschen', style: 'destructive', onPress: () => { deleteCollection(x.id); reload(); } },
                ])
              }
            >
              <Trash size={20} color={c.danger} />
            </Pressable>
          </View>
        ))}
      </Section>

      <GroupTitle>Aufzeichnen und Planen</GroupTitle>
      {!IS_WEB && (
      <Section icon={Route} title="Aufzeichnung" hint="Ansagen und Hinweise, Akku-Sparmodus, Spur an Wege anpassen.">
        <RecordingSettings />
      </Section>
      )}

      <PlanTimeSection sports={sports} />

      <SameRouteSection />

      {!IS_WEB && <VoiceSection />}

      <GroupTitle>Ansicht</GroupTitle>
      <Section icon={SunMoon} title="Darstellung" hint={`${theme === 'auto' ? (IS_WEB ? 'Wie am PC eingestellt.' : 'Wie am iPhone eingestellt.') : theme === 'hell' ? 'Immer hell.' : 'Immer dunkel.'} Ort und Land: ${places ? 'an' : 'aus'}.`}>
        <Segmented
          options={THEMES}
          value={theme === 'auto' ? 'Automatisch' : theme === 'hell' ? 'Hell' : 'Dunkel'}
          onChange={(v) => {
            const m = v === 'Hell' ? 'hell' : v === 'Dunkel' ? 'dunkel' : 'auto';
            setTheme(m);
            setThemeMode(m);
          }}
        />
        <View style={styles.settingRow}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 17, fontWeight: '600', color: c.text }}>Ort und Land anzeigen</Text>
            <Text style={{ fontSize: 13, color: c.muted, lineHeight: 18 }}>
              Zeigt Ort und Land am Start jeder Tour und Planung, z. B. Sonthofen, Deutschland.
            </Text>
          </View>
          <Switch {...SWITCH}
            value={places}
            trackColor={{ true: c.accent }}
            onValueChange={(v) => {
              setPlaces(v);
              setPlaceNamesEnabled(v);
            }}
          />
        </View>
        <Text style={{ fontSize: 13, color: c.muted, lineHeight: 18 }}>
          {`Dafür bekommt ${IS_WEB ? 'Photon (OpenStreetMap)' : 'Apples Kartendienst'} den Startpunkt, und deinen Standort, wenn du ihn als Zuhause festlegst.`}
        </Text>
        <ColorSwitches />
      </Section>

      <Section icon={MapIcon} title="Karten" hint={`Kartentyp: ${mapType.label}.${IS_WEB ? '' : ' Offline-Karten laden.'}`}>
        <Text style={{ fontSize: 13, color: c.muted, lineHeight: 18 }}>
          Stellst du auf einer Karte um, gilt das nur dort. Eine Änderung hier gilt wieder für alle anderen Karten. Planen hat einen eigenen Kartentyp, am Anfang „Standard“.
        </Text>
        <View style={styles.chips}>
          {MAP_TYPES.map((m) => {
            const on = m.id === mapType.id;
            return (
              <Chip key={m.id} fit plain label={m.label} active={on} onPress={() => setMapType(m.id)} />
            );
          })}
        </View>
        <DefaultRow name="peakRange" label="Gipfel neben der Tour bis" options={PEAK_RANGES} />
        <Text style={{ fontSize: 13, color: c.muted, lineHeight: 18 }}>So weit neben der Tour zeigt der Kartenknopf mit dem Berg die Gipfel. Er hat drei Stufen: aus, ein, ein mit Name und Höhe.</Text>
        {!IS_WEB && <Button variant="secondary" icon={HardDriveDownload} title="Offline-Karten verwalten" onPress={() => router.push('/offline')} />}
      </Section>

      <DefaultsSection sports={sports} />

      <GroupTitle>Daten sichern</GroupTitle>
      <Section icon={RefreshCw} title={IS_WEB ? 'Mit Handy abgleichen' : 'Mit PC abgleichen'} hint="Touren und Planungen auf beiden Geräten gleich halten.">
        <Button variant="secondary" icon={RefreshCw} title="Abgleich öffnen" onPress={() => router.push('/abgleich')} />
      </Section>

      <FolderSection />

      <Section
        icon={ShieldCheck}
        title="Sicherung"
        hint={backupDays == null ? 'Noch keine Sicherung erstellt.' : backupDays === 0 ? 'Letzte Sicherung: heute.' : `Letzte Sicherung vor ${backupDays} Tagen.`}
      >
        <Text style={{ fontSize: 13, color: c.muted, lineHeight: 18 }}>
          {IS_WEB
            ? 'Speichert Touren, Planungen, Sammlungen und Einstellungen in einer Datei, aber keine Fotos. Eine Sicherung vom iPhone kannst du hier laden, und umgekehrt.'
            : 'Speichert Touren, Planungen, Sammlungen und Einstellungen in einer Datei, aber keine Fotos und keine Offline-Karten. Lege sie z. B. in „Dateien“, auf dem PC oder per AirDrop ab. Damit kannst du sie auf ein neues iPhone übernehmen.'}
        </Text>
        <Button
          variant="secondary"
          icon={Download}
          title="Sicherung erstellen"
          onPress={() =>
            exportBackup()
              .then(() => setBackupDays(daysSinceBackup()))
              .catch((e) => Alert.alert('Fehler', String(e)))
          }
        />
        <Text style={{ fontSize: 13, color: c.muted, lineHeight: 18 }}>Ist die letzte Sicherung älter als 30 Tage, erinnert dich die App daran.</Text>
        <Button variant="secondary" icon={ArchiveRestore} title="Aus Sicherung wiederherstellen" onPress={onRestore} />
      </Section>

      <Section icon={Trash} title="Papierkorb" count={trash || undefined} hint={trash ? 'Gelöschte Touren und Planungen wiederherstellen.' : 'Leer.'}>
        <Text style={{ fontSize: 13, color: c.muted, lineHeight: 18 }}>
          Gelöschte Touren und Planungen bleiben hier 30 Tage. Der Papierkorb gilt nur für dieses Gerät, auch nach einem Abgleich.
        </Text>
        <Button variant="secondary" icon={Trash} title="Papierkorb öffnen" onPress={() => router.push('/papierkorb')} />
      </Section>

      <GroupTitle>Hilfe</GroupTitle>
      <Section icon={BookOpen} title="Anleitung" hint="Alle Funktionen kurz erklärt.">
        <Button variant="secondary" icon={Send} title="Anleitung teilen (z. B. WhatsApp)" onPress={() => Share.share({ message: GUIDE })} />
        <GuideText />
      </Section>

      <Section icon={Boxes} title="Daten und Dienste" hint="Was gespeichert wird und welche Dienste die App nutzt.">
        <Text style={{ fontSize: 15, color: c.text, lineHeight: 21 }}>Gespeichert wird nur auf deinen Geräten. Für Wege, Höhen und Orte fragt Summit Dienste im Internet.</Text>
        <Text style={{ fontSize: 13, color: c.muted, lineHeight: 18 }}>
          {IS_WEB
            ? 'Deine Touren liegen in diesem Browser und, wenn du einen gewählt hast, in deinem Ordner am PC. Ohne Ordner sind sie hier weg, wenn du die Browserdaten löschst.'
            : 'Löschst du die App, sind auch die Touren weg. Mach deshalb ab und zu eine Sicherung.'}
        </Text>
        <SubTitle>Verwendete Apps und Dienste</SubTitle>
        {SERVICES.map((sv) => (
          <View key={sv.name} style={[styles.row, { borderBottomColor: c.line, alignItems: 'flex-start', flexDirection: 'column', gap: 2 }]}>
            <Text style={{ fontSize: 17, fontWeight: '700', color: c.text }}>{sv.name}</Text>
            <Text style={{ fontSize: 15, color: c.text, lineHeight: 20 }}>{sv.what}</Text>
            <Text style={{ fontSize: 13, color: c.muted, lineHeight: 18 }}>Daten: {sv.data}</Text>
          </View>
        ))}
        <Text style={{ fontSize: 13, color: c.muted }}>Alles kostenlos, kein Konto für die App selbst. Kartendaten © OpenStreetMap-Mitwirkende.</Text>
      </Section>

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 4 }}>
        <Info size={14} color={c.muted} />
        <Text style={{ fontSize: 13, color: c.muted }}>{VERSION_TEXT}</Text>
      </View>

      <NameDialog
        visible={colName != null}
        title="Sammlung umbenennen"
        initial={colName?.name ?? ''}
        onCancel={() => setColName(null)}
        onDone={(name) => {
          if (colName && name.trim()) renameCollection(colName.id, name.trim());
          setColName(null);
          reload();
        }}
      />

      <BottomSheet visible={draft != null} title={draft?.id ? 'Sportart bearbeiten' : 'Neue Sportart'} onClose={() => setDraft(null)}>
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
          {Object.keys(SPORT_ICONS).filter((k) => k !== 'car').map((key) => {
            const on = draft?.icon === key;
            return (
              <Pressable
                key={key}
                onPress={() => setDraft((d) => (d ? { ...d, icon: key } : d))}
                style={[styles.iconPick, { backgroundColor: on ? c.accentSoft : c.surface2, borderColor: on ? c.accent : 'transparent' }]}
              >
                <SportSymbol icon={key} size={24} color={on ? c.accentText : undefined} />
              </Pressable>
            );
          })}
        </View>
        <Button style={{ marginTop: 16 }} icon={Check} title="Speichern" onPress={save} />
      </BottomSheet>
    </ScrollView>
  );
}

/** Überschrift über mehreren Punkten */
function GroupTitle({ children, first }: { children: string; first?: boolean }) {
  const c = useColors();
  return <Text accessibilityRole="header" style={{ fontSize: 15, fontWeight: '700', color: c.muted, marginTop: first ? 0 : 12, marginLeft: 4 }}>{children}</Text>;
}

/** Überschrift in einem aufgeklappten Punkt */
function SubTitle({ children }: { children: string }) {
  const c = useColors();
  return <Text accessibilityRole="header" style={{ fontSize: 17, fontWeight: '700', color: c.text, marginTop: 10 }}>{children}</Text>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  iconBtn: { padding: 6 },
  settingRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  label: { fontSize: 15, fontWeight: '600', marginTop: 14, marginBottom: 6 },
  input: { borderRadius: radius.l, paddingHorizontal: 14, paddingVertical: 12, fontSize: 17 },
  iconGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  iconPick: { width: 52, height: 52, borderWidth: 2, borderRadius: radius.m, alignItems: 'center', justifyContent: 'center' },
});
