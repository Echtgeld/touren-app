import { FolderOpen, FolderX, RefreshCw } from 'lucide-react-native';
import { useState, useSyncExternalStore } from 'react';
import { Alert, Text } from 'react-native';

import { Section } from '@/components/Section';
import { Button } from '@/components/ui';
import { useColors } from '@/theme/colors';
import { chooseFolder, FOLDER_FILE, FOLDER_SUPPORTED, forgetFolder, getFolder, openFolder, subscribeFolder } from '@/web/folder';

/** Einstellungen → Ordner am PC: wo die Datei mit den Touren liegt */
export function FolderSection() {
  const c = useColors();
  const folder = useSyncExternalStore(subscribeFolder, getFolder);
  const [busy, setBusy] = useState(false);
  const run = (fn: () => Promise<unknown>) => () => {
    setBusy(true);
    fn()
      .catch((e) => Alert.alert('Ordner nicht nutzbar', String(e instanceof Error ? e.message : e)))
      .finally(() => setBusy(false));
  };
  const hint = {
    aus: 'Noch kein Ordner gewählt.',
    getrennt: `„${folder.name}“ ist gerade nicht verbunden.`,
    verbunden: `Deine Touren liegen im Ordner „${folder.name}“.`,
    fehler: `Speichern in „${folder.name}“ klappt nicht.`,
  }[folder.status];
  const text = { fontSize: 14, color: c.muted, lineHeight: 20 };
  return (
    <Section icon={FolderOpen} title="Ordner am PC" hint={hint}>
      {!FOLDER_SUPPORTED ? (
        <Text style={text}>Dieser Browser kann nicht in einem Ordner speichern. Nimm dafür Chrome oder Edge.</Text>
      ) : (
        <>
          <Text style={text}>
            {`Summit speichert alle Touren, Planungen und Einstellungen in der Datei „${FOLDER_FILE}“ in deinem Ordner und hält sie nach jeder Änderung aktuell. Nach dem Öffnen von Summit fragt der Browser einmal, ob er den Ordner bearbeiten darf.`}
          </Text>
          {folder.savedAt != null && <Text style={text}>{`Zuletzt gespeichert: ${new Date(folder.savedAt).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })} Uhr.`}</Text>}
          {folder.error && <Text style={{ ...text, color: c.text }}>{folder.error}</Text>}
          {(folder.status === 'getrennt' || folder.status === 'fehler') && <Button icon={RefreshCw} title="Ordner verbinden" disabled={busy} onPress={run(openFolder)} />}
          <Button variant="secondary" icon={FolderOpen} title={folder.status === 'aus' ? 'Ordner wählen' : 'Anderen Ordner wählen'} disabled={busy} onPress={run(chooseFolder)} />
          {folder.status !== 'aus' && (
            <Button
              variant="secondary"
              icon={FolderX}
              title="Ordner nicht mehr nutzen"
              disabled={busy}
              onPress={() =>
                Alert.alert('Ordner nicht mehr nutzen?', 'Deine Touren bleiben im Browser. Die Datei im Ordner bleibt liegen, wird aber nicht mehr aktualisiert.', [
                  { text: 'Nicht mehr nutzen', onPress: run(forgetFolder) },
                  { text: 'Abbrechen', style: 'cancel' },
                ])
              }
            />
          )}
        </>
      )}
    </Section>
  );
}
