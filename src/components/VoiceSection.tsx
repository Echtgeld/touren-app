import { Mic } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { Section } from '@/components/Section';
import { getVoiceWords, setVoiceWord, VOICE_COMMANDS } from '@/lib/voice';
import { radius, useColors } from '@/theme/colors';

/** Einstellungen → Spracheingabe: Wörter für die Sprachbefehle bei der Namenseingabe */
export function VoiceSection() {
  const c = useColors();
  const [words, setWords] = useState(getVoiceWords());
  return (
    <Section icon={Mic} title="Spracheingabe" hint="Tournamen per Sprache, Befehlswörter ändern.">
      <Text style={{ fontSize: 14, color: c.muted, lineHeight: 20 }}>
        Beim Namen einer Tour oder Planung das Mikrofon antippen und sprechen. Diese Wörter werden als Befehl ausgeführt und nicht in den Namen geschrieben. Die Erkennung läuft nur auf dem iPhone.
      </Text>
      {VOICE_COMMANDS.map((cmd) => (
        <View key={cmd.id} style={styles.row}>
          <Text style={{ flex: 1, fontSize: 15, color: c.text }}>{cmd.what}</Text>
          <TextInput
            value={words[cmd.id]}
            onChangeText={(v) => setWords((w) => ({ ...w, [cmd.id]: v }))}
            onEndEditing={() => {
              setVoiceWord(cmd.id, words[cmd.id]);
              setWords(getVoiceWords());
            }}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder={cmd.word}
            placeholderTextColor={c.muted}
            style={[styles.input, { backgroundColor: c.surface2, color: c.text }]}
          />
        </View>
      ))}
    </Section>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  input: { width: 130, borderRadius: radius.m, paddingHorizontal: 12, paddingVertical: 9, fontSize: 16 },
});
