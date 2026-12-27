import { Files, FolderOpen, MonitorSmartphone } from 'lucide-react-native';
import { memo, useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Switch, Text, View } from 'react-native';

import { BottomSheet, CheckBox, SheetButton, SheetFooter, SheetRow } from '@/components/BottomSheet';
import { type GpxFile, importGpxAsPlans, importGpxAsTours, moveImported, pickGpxFiles, pickGpxFolder, sharedFolderGpx } from '@/lib/importExport';
import { SWITCH } from '@/lib/platform';
import { useColors } from '@/theme/colors';

const KINDS = {
  touren: { title: 'Touren importieren', one: 'Tour', many: 'Touren', run: importGpxAsTours },
  planungen: { title: 'Planungen importieren', one: 'Planung', many: 'Planungen', run: importGpxAsPlans },
};

/**
 * GPX-Import für Touren und Planungen: einzelne Dateien oder ein ganzer Ordner. Die Dateien eines Ordners
 * stehen danach zum Anhaken in einer Liste, denn die Dateiauswahl des iPhones lässt sich nicht um „Alle auswählen“ erweitern.
 * Das Fenster bleibt offen, während das iPhone seine Dateiauswahl darüber zeigt.
 */
export function GpxImportSheet({ visible, kind, fallbackSport, onClose, onDone }: {
  visible: boolean;
  kind: keyof typeof KINDS;
  fallbackSport: string;
  onClose: () => void;
  /** nach dem Import. „single“ = id, wenn genau eine Datei gewählt und übernommen wurde */
  onDone: (single: number | null) => void;
}) {
  const c = useColors();
  const k = KINDS[kind];
  const [list, setList] = useState<{ files: GpxFile[]; shared: boolean } | null>(null);
  const [sel, setSel] = useState<ReadonlySet<string>>(new Set());
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [shared, setShared] = useState<GpxFile[]>([]);
  useEffect(() => {
    if (!visible) return;
    setList(null);
    setProgress(null);
    setShared(sharedFolderGpx().map((f) => ({ name: f.name, uri: f.uri })));
  }, [visible]);

  const toggle = useCallback((uri: string) => {
    setSel((old) => {
      const next = new Set(old);
      if (!next.delete(uri)) next.add(uri);
      return next;
    });
  }, []);

  function show(files: GpxFile[], fromShared: boolean) {
    setSel(new Set(files.map((f) => f.uri)));
    setList({ files, shared: fromShared });
  }

  async function chooseFolder() {
    try {
      const files = await pickGpxFolder();
      if (!files) return;
      if (files.length === 0) return Alert.alert('Keine GPX-Dateien', 'In diesem Ordner liegen keine GPX-Dateien. Unterordner werden nicht durchsucht.');
      show(files, false);
    } catch (e) {
      Alert.alert('Ordner nicht lesbar', String(e));
    }
  }

  async function chooseFiles() {
    try {
      const res = await pickGpxFiles();
      if (res) await run(res.files, false, res.other);
    } catch (e) {
      Alert.alert('Import fehlgeschlagen', String(e));
    }
  }

  async function run(files: GpxFile[], fromShared: boolean, other = 0) {
    setProgress({ done: 0, total: files.length });
    try {
      const res = await k.run(files, fallbackSport, (done, total) => setProgress({ done, total }));
      if (fromShared) moveImported(res.read);
      const n = res.ids.length;
      const failed = res.failed + other;
      onClose();
      const single = n === 1 && !res.skipped && !failed ? res.ids[0] : null;
      onDone(single);
      if (single && kind === 'planungen') return; // die Planung öffnet sich gleich
      Alert.alert(
        'Import abgeschlossen',
        `${n} ${n === 1 ? k.one : k.many} übernommen` +
          (res.skipped ? `, ${res.skipped} ${res.skipped === 1 ? 'war' : 'waren'} schon vorhanden` : '') +
          (failed ? `, ${failed} ${failed === 1 ? 'Datei konnte' : 'Dateien konnten'} nicht gelesen werden` : '') + '.',
      );
    } catch (e) {
      onClose();
      Alert.alert('Import fehlgeschlagen', String(e));
    }
  }

  const close = () => {
    if (!progress) onClose();
  };

  if (progress) {
    return (
      <BottomSheet visible={visible} title={k.title} onClose={close}>
        <View style={styles.progress}>
          <ActivityIndicator color={c.accent} />
          <Text style={{ color: c.text, fontSize: 17 }}>Importiere {progress.done} von {progress.total} …</Text>
        </View>
      </BottomSheet>
    );
  }

  if (list) {
    const all = sel.size === list.files.length;
    const setAll = (on: boolean) => setSel(new Set(on ? list.files.map((f) => f.uri) : []));
    return (
      <BottomSheet
        visible={visible}
        title={k.title}
        onClose={close}
        footer={
          <SheetFooter>
            <SheetButton title="Zurück" onPress={() => setList(null)} />
            <SheetButton
              primary
              disabled={sel.size === 0}
              title={sel.size === 1 ? '1 Datei importieren' : `${sel.size} Dateien importieren`}
              onPress={() => run(list.files.filter((f) => sel.has(f.uri)), list.shared)}
            />
          </SheetFooter>
        }
      >
        <SheetRow
          label="Alle auswählen"
          selected
          onPress={() => setAll(!all)}
          right={<Switch {...SWITCH} value={all} onValueChange={setAll} trackColor={{ true: c.accent, false: c.line }} />}
        />
        {list.files.map((f) => <FileRow key={f.uri} file={f} on={sel.has(f.uri)} onToggle={toggle} />)}
      </BottomSheet>
    );
  }

  return (
    <BottomSheet visible={visible} title={k.title} onClose={close}>
      <SheetRow icon={<FolderOpen size={22} color={c.text} />} label="Alle Dateien eines Ordners" onPress={chooseFolder} />
      <SheetRow icon={<Files size={22} color={c.text} />} label="Einzelne Dateien auswählen" onPress={chooseFiles} />
      {shared.length > 0 && (
        <SheetRow icon={<MonitorSmartphone size={22} color={c.text} />} label={`Vom PC übertragene Dateien (${shared.length})`} onPress={() => show(shared, true)} />
      )}
    </BottomSheet>
  );
}

/** Eigene Zeile, damit beim Antippen in langen Listen nur diese neu gezeichnet wird */
const FileRow = memo(function FileRow({ file, on, onToggle }: { file: GpxFile; on: boolean; onToggle: (uri: string) => void }) {
  return <SheetRow label={file.name.replace(/\.gpx$/i, '')} onPress={() => onToggle(file.uri)} right={<CheckBox on={on} />} />;
});

const styles = StyleSheet.create({
  progress: { flexDirection: 'row', gap: 12, alignItems: 'center', justifyContent: 'center', paddingVertical: 32 },
});
