import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { Mic, MicOff } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { applySpeech, getVoiceWords } from '@/lib/voice';
import { IS_WEB } from '@/lib/platform';
import { radius, useColors } from '@/theme/colors';

/**
 * Eingabe eines Namens (z. B. Tourname) mit Tastatur oder Sprache.
 * Per Sprache gelten Befehle wie „fertig“, „löschen“, „zurück“ (Einstellungen → Spracheingabe).
 * Die Erkennung läuft nur auf dem iPhone selbst, es geht nichts ins Internet.
 */
export function NameDialog({
  visible,
  title,
  initial,
  onDone,
  onCancel,
}: {
  visible: boolean;
  title: string;
  initial: string;
  onDone: (name: string) => void;
  onCancel: () => void;
}) {
  const c = useColors();
  const [text, setText] = useState(initial);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [hint, setHint] = useState<string | null>(null);
  const textRef = useRef(text);
  textRef.current = text;
  // Solange das Mikrofon an ist, nach jedem Satz automatisch weiter zuhören
  const wantListen = useRef(false);
  const words = getVoiceWords();

  useEffect(() => {
    if (visible) {
      setText(initial);
      setInterim('');
      setHint(null);
    } else stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  function stop() {
    if (IS_WEB) return; // am PC keine Spracheingabe
    wantListen.current = false;
    setListening(false);
    setInterim('');
    try {
      ExpoSpeechRecognitionModule.abort();
    } catch {
      // läuft nicht
    }
  }

  function startOnce() {
    ExpoSpeechRecognitionModule.start({
      lang: 'de-DE',
      interimResults: true,
      continuous: false,
      requiresOnDeviceRecognition: true,
      addsPunctuation: false,
      iosTaskHint: 'dictation',
    });
  }

  async function toggleMic() {
    if (listening) return stop();
    const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!perm.granted) {
      setHint('Mikrofon oder Spracherkennung nicht erlaubt. Bitte in den iPhone-Einstellungen bei Summit erlauben.');
      return;
    }
    if (!ExpoSpeechRecognitionModule.supportsOnDeviceRecognition()) {
      setHint('Dieses iPhone kann Sprache nicht ohne Internet erkennen. Nutze das Mikrofon der Tastatur.');
      return;
    }
    wantListen.current = true;
    setListening(true);
    setHint(null);
    startOnce();
  }

  useSpeechRecognitionEvent('result', (e) => {
    const said = e.results[0]?.transcript ?? '';
    if (!e.isFinal) return setInterim(said);
    setInterim('');
    const r = applySpeech(textRef.current, said, words);
    setText(r.text);
    if (r.action === 'fertig') {
      stop();
      onDone(r.text.trim());
    } else if (r.action === 'abbrechen') {
      stop();
      onCancel();
    }
  });
  useSpeechRecognitionEvent('end', () => {
    if (wantListen.current) {
      try {
        startOnce();
      } catch {
        stop();
      }
    } else setListening(false);
  });
  useSpeechRecognitionEvent('error', (e) => {
    if (e.error === 'no-speech' || e.error === 'aborted') return;
    setHint(`Spracherkennung: ${e.message || e.error}`);
    stop();
  });

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <KeyboardAvoidingView behavior="padding" style={styles.backdrop}>
        <View style={[styles.box, { backgroundColor: c.surface }]}>
          <Text style={{ fontSize: 18, fontWeight: '700', color: c.text }}>{title}</Text>
          <View style={[styles.inputRow, { backgroundColor: c.surface2 }]}>
            <TextInput
              value={interim ? `${text} ${interim}`.trim() : text}
              onChangeText={setText}
              autoFocus={!listening}
              placeholder="Name"
              placeholderTextColor={c.muted}
              returnKeyType="done"
              onSubmitEditing={() => onDone(text.trim())}
              style={{ flex: 1, fontSize: 17, color: c.text, paddingVertical: 10 }}
            />
            {!IS_WEB && (
            <Pressable
              onPress={toggleMic}
              accessibilityLabel={listening ? 'Spracheingabe beenden' : 'Spracheingabe'}
              style={[styles.mic, { backgroundColor: listening ? c.danger : c.accent }]}
            >
              {listening ? <MicOff size={20} color="#fff" /> : <Mic size={20} color={c.onAccent} />}
            </Pressable>
            )}
          </View>
          {!IS_WEB && (
          <Text style={{ fontSize: 13, color: c.muted, lineHeight: 18 }}>
            {listening ? 'Ich höre zu … ' : 'Mikrofon antippen und sprechen. '}
            Befehle: „{words.fertig}“, „{words.loeschen}“, „{words.zurueck}“, „{words.abbrechen}“, „{words.heute}“
          </Text>
          )}
          {hint && <Text style={{ fontSize: 13, color: c.danger }}>{hint}</Text>}
          <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end' }}>
            <Pressable onPress={onCancel} style={styles.btn}>
              <Text style={{ fontSize: 16, color: c.text }}>Abbrechen</Text>
            </Pressable>
            <Pressable onPress={() => onDone(text.trim())} style={[styles.btn, { backgroundColor: c.accent }]}>
              <Text style={{ fontSize: 16, fontWeight: '700', color: c.onAccent }}>OK</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', padding: 20 },
  box: { borderRadius: radius.l, padding: 18, gap: 12 },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: radius.m, paddingLeft: 12, paddingRight: 6 },
  mic: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  btn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: radius.m },
});
