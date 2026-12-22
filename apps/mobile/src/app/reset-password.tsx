import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { Body, Button, Card, Chip, ErrorText, Field, Screen, Title } from '../components/ui';
import { useSession } from '../state/session';

/** Opened by the link in a password email: bizquest://reset-password?code=... */
export default function ResetPasswordScreen() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  const { finishReset } = useSession();
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    setError(null);
    setBusy(true);
    try {
      await finishReset(code!, password);
      router.replace('/');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Card>
        <Title>Choose a new password</Title>
        {code ? (
          <>
            <Field label="New password" value={password} onChangeText={setPassword} secureTextEntry={!show} autoCapitalize="none" autoCorrect={false} placeholder="At least 8 letters and numbers" />
            <View style={{ flexDirection: 'row' }}>
              <Chip label={show ? 'Hide password' : 'Show password'} selected={show} onPress={() => setShow((v) => !v)} />
            </View>
            <ErrorText>{error}</ErrorText>
            <Button label="Save and sign in" onPress={save} busy={busy} />
          </>
        ) : (
          <Body muted>This link has expired or was already used. Go back to the app and tap Forgot password? again.</Body>
        )}
        <Button label="Back to the app" kind="ghost" onPress={() => router.replace('/')} />
      </Card>
    </Screen>
  );
}
