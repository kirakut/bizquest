import { useEffect, useState } from 'react';
import { View } from 'react-native';
import type { RegionCode } from '@bizquest/game-engine';

import { space } from '../config/theme';
import { resetGuest } from '../services/guest';
import { forgetTestPlayer, newTestPlayer, rememberTestPlayer, testPlayers, type TestPlayer } from '../services/testPlayers';
import { useSession } from '../state/session';
import { Body, Button, Card, Chip, ErrorText, Title } from './ui';

/** Shortcuts on the sign-in screen of test builds. */
export function TestTools({ region, onGuestReset }: { region: RegionCode; onGuestReset: () => void }) {
  const { signIn, signUp } = useSession();
  const [players, setPlayers] = useState<TestPlayer[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    testPlayers().then(setPlayers).catch(() => undefined);
  }, []);

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  const create = () =>
    run(async () => {
      const player = newTestPlayer(region);
      // Saved first: signing in replaces this screen.
      await rememberTestPlayer(player);
      try {
        await signUp(player);
      } catch (e) {
        await forgetTestPlayer(player.email);
        throw e;
      }
    });

  const resume = (player: TestPlayer) =>
    run(async () => {
      try {
        await signIn(player.email, player.password);
      } catch (e) {
        if (e instanceof Error && e.message === 'Email or password is wrong') {
          await forgetTestPlayer(player.email);
          setPlayers(await testPlayers());
          throw new Error(`${player.username} no longer exists, so it was removed from this list`);
        }
        throw e;
      }
    });

  return (
    <Card>
      <Title>Test build shortcuts</Title>
      <Body muted>No email or password needed. Every new test player starts fresh, with today&apos;s puzzles unplayed.</Body>
      <Button label="Play as a new test player" onPress={create} busy={busy} />
      {players.length > 0 ? (
        <>
          <Body muted>Or go back to one from this phone:</Body>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
            {players.map((p) => (
              <Chip key={p.email} label={p.username} onPress={() => resume(p)} />
            ))}
          </View>
        </>
      ) : null}
      <Button label="Reset the free guest games" kind="ghost" onPress={() => run(async () => { await resetGuest(); onGuestReset(); })} />
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}
