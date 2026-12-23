import { useState } from 'react';
import { View } from 'react-native';
import { REGIONS } from '@bizquest/game-engine';

import { ScopeRow } from '../components/Pickers';
import { Body, Button, Card, Chip, ErrorText, Field, Screen, Title } from '../components/ui';
import { env } from '../config/env';
import { space } from '../config/theme';
import { backend } from '../services';
import { usePrefs } from '../state/prefs';
import { useSession, useUser } from '../state/session';

export default function ProfileScreen() {
  const user = useUser();
  const { updateProfile, signOut } = useSession();
  const { scope } = usePrefs();
  const [username, setUsername] = useState(user.username);
  const [phone, setPhone] = useState(user.phone);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function save(patch: Parameters<typeof updateProfile>[0]) {
    setError(null);
    setSaved(false);
    try {
      await updateProfile(patch);
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
    }
  }

  return (
    <Screen>
      <Card>
        <Title>Account</Title>
        <Body muted>{user.email}</Body>
        <Field label="Username" value={username} onChangeText={setUsername} autoCapitalize="none" />
        <Field label="Mobile number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
        <ErrorText>{error}</ErrorText>
        {saved ? <Body muted>Saved.</Body> : null}
        <Button label="Save" onPress={() => save(phone || user.phone ? { username, phone } : { username })} />
      </Card>
      {backend.passwordReset ? <ChangePassword /> : null}
      <Card>
        <Title>Home country</Title>
        <Body muted>Sets your leaderboard and when your daily puzzle changes (your midnight).</Body>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
          {REGIONS.map((r) => (
            <Chip key={r.code} label={`${r.flag} ${r.name}`} selected={user.region === r.code} onPress={() => save({ region: r.code })} />
          ))}
        </View>
      </Card>
      <ScopeRow scope={scope} />
      <Card>
        <Title>Premium</Title>
        <Body muted>Ad-free play and extra game packs will live here. Not switched on yet.</Body>
      </Card>
      <Button kind="danger" label="Sign out" onPress={signOut} />
      <Body muted>
        Environment: {env.appEnv} · Data: {backend.name}
      </Body>
      <Body muted>
        Logos belong to their owners, who aren&apos;t connected with BizQuest. Drawings from Simple Icons (CC0) and Arcticons (CC BY-SA 4.0, recoloured).
      </Body>
    </Screen>
  );
}

/** For players who were given a temporary password, or just want a new one. */
function ChangePassword() {
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  async function save() {
    setError(null);
    setSaved(false);
    setBusy(true);
    try {
      await backend.passwordReset?.change(password);
      setPassword('');
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <Title>Password</Title>
      <Field label="New password" value={password} onChangeText={setPassword} secureTextEntry={!show} autoCapitalize="none" autoCorrect={false} placeholder="At least 8 letters and numbers" />
      <View style={{ flexDirection: 'row' }}>
        <Chip label={show ? 'Hide password' : 'Show password'} selected={show} onPress={() => setShow((v) => !v)} />
      </View>
      <ErrorText>{error}</ErrorText>
      {saved ? <Body muted>Password changed.</Body> : null}
      <Button label="Change password" onPress={save} busy={busy} disabled={!password} />
    </Card>
  );
}
