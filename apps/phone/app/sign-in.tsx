import { useState } from 'react';
import { KeyboardAvoidingView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Fold } from '~/home/Home';
import { Field } from '~/look/Field';
import { Button, useAct } from '~/look/Press';
import { Text } from '~/look/Text';
import { usePalette } from '~/look/theme';
import { HOSTED } from '~/session/server';
import { signIn } from '~/session/sign-in';

export default function SignIn() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const [own, setOwn] = useState<string | null>(null);
  const { act, busy, problem } = useAct();

  const go = () => {
    act(async () => {
      const typed = own?.trim() ?? '';

      await signIn(typed === '' ? HOSTED : new URL(/^https?:\/\//u.test(typed) ? typed : `https://${typed}`).origin);
    });
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: palette.bg, paddingHorizontal: 26, paddingTop: insets.top, paddingBottom: insets.bottom + 18 }}>
      <View style={{ flex: 1, justifyContent: 'center', gap: 16 }}>
        <View style={{ marginLeft: -6 }}><Fold size={62} color={palette.accent} /></View>
        <Text kind="hero" style={{ fontSize: 40, lineHeight: 45 }}>Kinu</Text>
        <Text kind="chat" ink="text2">Agents with their own files and computers. They keep working when you put the phone away.</Text>
      </View>
      <View style={{ gap: 12 }}>
        {problem !== null && <Text kind="quiet" ink="danger">{problem}</Text>}
        {own !== null && <Field label="Address of your Kinu" value={own} onChangeText={setOwn} placeholder="kinu.example.com" autoFocus autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="go" onSubmitEditing={go} />}
        <Button look="primary" size="large" label="Sign in" busy={busy} disabled={own?.trim() === ''} onPress={go} />
        <Button look="quiet" label={own === null ? 'Use a Kinu you host' : 'Use kinu.run'} onPress={() => { setOwn(own === null ? '' : null); }} />
      </View>
    </KeyboardAvoidingView>
  );
}
