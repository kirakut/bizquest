import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { REGIONS, type RegionCode } from '@bizquest/game-engine';

import { TestTools } from '../components/TestTools';
import { Button, Card, Chip, ErrorText, Field, Screen } from '../components/ui';
import { env } from '../config/env';
import { colors, space } from '../config/theme';
import { backend } from '../services';
import { GUEST_GAMES, resetGuest } from '../services/guest';
import { useGuest } from '../state/guest';
import { useSession } from '../state/session';

export default function LoginScreen() {
  const { signIn, signUp } = useSession();
  const guest = useGuest();
  const [mode, setMode] = useState<'signin' | 'signup'>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [phone, setPhone] = useState('');
  const [username, setUsername] = useState('');
  const [region, setRegion] = useState<RegionCode>('AU');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>) {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  const submit = () => run(() => (mode === 'signin' ? signIn(email, password) : signUp({ email, password, phone, username, region })));
  const forgot = () =>
    run(async () => {
      await backend.passwordReset?.request(email);
      setNotice(`If ${email.trim()} has an account, a link is on its way. Open it on this phone.`);
    });
  const playMore = () =>
    run(async () => {
      await resetGuest();
      router.push('/play/practice');
    });

  return (
    <Screen>
      <View style={styles.hero}>
        <Text style={styles.logo}>BizQuest</Text>
        <Text style={styles.tagline}>Business puzzles and quizzes. Learn a fact every round.</Text>
      </View>
      {guest && guest.gamesLeft > 0 ? (
        <View style={{ gap: space(1) }}>
          <Button
            label={guest.gamesLeft === GUEST_GAMES ? `Play ${GUEST_GAMES} games free, no account` : `Keep playing (${guest.gamesLeft} free ${guest.gamesLeft === 1 ? 'game' : 'games'} left)`}
            kind="secondary"
            onPress={() => router.push('/play/practice')}
          />
          {guest.points > 0 ? <Text style={styles.footer}>You have {guest.points} points. Create an account to keep them.</Text> : null}
        </View>
      ) : guest ? (
        <View style={{ gap: space(2) }}>
          <Text style={styles.tagline}>
            You&apos;ve played your {GUEST_GAMES} free games. Create a free account to keep playing{guest.points > 0 ? ` and keep your ${guest.points} points` : ''}.
          </Text>
          {env.testTools ? <Button label={`Play ${GUEST_GAMES} more without an account (test build)`} kind="secondary" onPress={playMore} busy={busy} /> : null}
        </View>
      ) : null}
      {env.testTools ? <TestTools region={region} /> : null}
      <Card>
        <View style={styles.tabs}>
          <Chip label="Create account" selected={mode === 'signup'} onPress={() => setMode('signup')} />
          <Chip label="Sign in" selected={mode === 'signin'} onPress={() => setMode('signin')} />
        </View>
        <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" placeholder="you@example.com" />
        <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry={!showPassword} autoCapitalize="none" autoCorrect={false} placeholder="At least 8 letters and numbers" />
        <View style={styles.tabs}>
          <Chip label={showPassword ? 'Hide password' : 'Show password'} selected={showPassword} onPress={() => setShowPassword((v) => !v)} />
        </View>
        {mode === 'signup' ? (
          <>
            <Field label="Mobile number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="+61 412 345 678" />
            <Field label="Username (shown on leaderboards)" value={username} onChangeText={setUsername} autoCapitalize="none" placeholder="market_whiz" />
            <Text style={styles.label}>Your region</Text>
            <View style={styles.regions}>
              {REGIONS.map((r) => (
                <Chip key={r.code} label={`${r.flag} ${r.name}`} selected={region === r.code} onPress={() => setRegion(r.code)} />
              ))}
            </View>
          </>
        ) : null}
        <ErrorText>{error}</ErrorText>
        <Button label={mode === 'signin' ? 'Sign in' : 'Create account'} onPress={submit} busy={busy} />
        {notice ? <Text style={styles.label}>{notice}</Text> : null}
        {mode === 'signin' && backend.passwordReset ? <Button label="Forgot password?" kind="ghost" onPress={forgot} disabled={busy} /> : null}
      </Card>
      <Text style={styles.footer}>
        {env.backend === 'device'
          ? 'Prototype mode: your account and scores are saved on this phone only.'
          : `Connected to the ${env.appEnv} server.`}
        {'\n'}We only store your email, password (encrypted) and mobile number.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', paddingVertical: space(6), gap: space(2) },
  logo: { fontSize: 40, fontWeight: '900', color: colors.navy },
  tagline: { fontSize: 15, color: colors.muted, textAlign: 'center' },
  tabs: { flexDirection: 'row', gap: space(2), marginBottom: space(2) },
  label: { fontSize: 13, fontWeight: '600', color: colors.muted },
  regions: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginBottom: space(2) },
  footer: { fontSize: 12, color: colors.muted, textAlign: 'center' },
});
