// First launch (and after Settings → Change journal): which journal this phone records into.
// The public APK has no address or password built in, so each person enters their own here.
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type TextInputInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Button from './Button';
import { Colors, Fonts, FontSize, Spacing, Type } from '../constants/theme';
import { describeConnectProblem, normalizeJournalAddress, type ConnectEvent, type ConnectState } from '../state/connectMachine';
import { testJournal } from '../services/api';
import { saveConnection } from '../services/connection';

const SETUP_GUIDE = 'https://github.com/isstiaung/riff-journal#set-up-your-own-journal';

interface Props {
  state: Extract<ConnectState, { kind: 'setup' }>;
  send: (event: ConnectEvent) => boolean;
}

export default function ConnectScreen({ state, send }: Props) {
  const [address, setAddress] = useState('');
  const [password, setPassword] = useState('');
  const passwordRef = useRef<TextInputInstance>(null);
  const ready = address.trim() !== '' && password !== '';

  const edit = (setter: (v: string) => void) => (value: string) => {
    setter(value);
    send({ type: 'EDIT' });
  };

  const connect = async () => {
    if (!ready || !send({ type: 'SUBMIT' })) return;
    const url = normalizeJournalAddress(address);
    if (!url) {
      send({ type: 'FAILED', problem: 'invalid-address' });
      return;
    }
    const problem = await testJournal(url, password);
    if (problem) {
      send({ type: 'FAILED', problem });
      return;
    }
    try {
      await saveConnection({ url, password });
    } catch {
      send({ type: 'FAILED', problem: 'unreachable' });
      return;
    }
    send({ type: 'SUCCEEDED', url });
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.title} accessibilityRole="header">
            Connect your journal
          </Text>
          <Text style={styles.body}>
            Your riffs are kept on your own Cloudflare site. Enter its address and the password you set
            there. Both stay on this phone.
          </Text>

          <Text style={styles.label} nativeID="address-label">
            Address
          </Text>
          <TextInput
            style={styles.input}
            value={address}
            onChangeText={edit(setAddress)}
            placeholder="https://my-riffs.pages.dev"
            placeholderTextColor={Colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            textContentType="URL"
            returnKeyType="next"
            editable={!state.checking}
            onSubmitEditing={() => passwordRef.current?.focus()}
            accessibilityLabelledBy="address-label"
          />

          <Text style={styles.label} nativeID="password-label">
            Password
          </Text>
          <TextInput
            ref={passwordRef}
            style={styles.input}
            value={password}
            onChangeText={edit(setPassword)}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            textContentType="password"
            returnKeyType="go"
            editable={!state.checking}
            onSubmitEditing={connect}
            accessibilityLabelledBy="password-label"
          />

          {/* Always takes its space, so the button never moves when a problem appears. */}
          <Text style={styles.problem} accessibilityLiveRegion="polite">
            {state.problem ? describeConnectProblem(state.problem) : ' '}
          </Text>

          <Button label="Connect" onPress={connect} size="hero" loading={state.checking} disabled={!ready} />

          <Pressable onPress={() => Linking.openURL(SETUP_GUIDE)} accessibilityRole="link" style={styles.help}>
            <Text style={styles.helpText}>
              No journal yet? <Text style={styles.helpLink}>How to set one up</Text>
            </Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  flex: { flex: 1 },
  content: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.xxl, paddingBottom: Spacing.xl },
  title: { ...Type.title, marginBottom: Spacing.md },
  body: { ...Type.body, color: Colors.textSecondary, marginBottom: Spacing.xl },
  label: { ...Type.smallBold, marginBottom: Spacing.sm },
  input: {
    fontFamily: Fonts.body,
    backgroundColor: Colors.surface,
    color: Colors.text,
    fontSize: FontSize.md,
    // Fixed height: a field must not grow when text (or a password's dots) appears.
    height: 56,
    paddingVertical: 0,
    paddingHorizontal: Spacing.md,
    textAlignVertical: 'center',
    borderRadius: 14,
    marginBottom: Spacing.lg,
  },
  problem: { ...Type.small, color: Colors.error, minHeight: 40, marginTop: -Spacing.sm, marginBottom: Spacing.sm },
  help: { marginTop: Spacing.lg, paddingVertical: Spacing.sm },
  helpText: { ...Type.small },
  helpLink: { fontFamily: Fonts.bodyBold, color: Colors.accent },
});
