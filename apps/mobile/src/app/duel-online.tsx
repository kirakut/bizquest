import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { MAX_PLAYERS, solutionText, type GameType, type MatchMode } from '@bizquest/game-engine';

import type { Outcome } from '../components/boardKit';
import { GameBoard } from '../components/GameBoard';
import { GamePicker, PuzzleFilters, ScopeRow } from '../components/Pickers';
import { Body, Button, Card, Chip, ErrorText, Field, Screen, Title } from '../components/ui';
import { colors, space } from '../config/theme';
import { backend, type OnlineMatch } from '../services';
import { usePrefs } from '../state/prefs';
import { useUser } from '../state/session';

/**
 * A duel between phones: the host shares a six-character code, everyone solves
 * the same puzzle at the same time, and the server keeps the scores.
 * The match is re-read every few seconds while waiting for other players.
 */
const POLL_MS = 3000;

export default function OnlineDuelScreen() {
  const user = useUser();
  const { scope, filter, setFilter } = usePrefs();
  const [gameType, setGameType] = useState<GameType>('bizword');
  const [mode, setMode] = useState<MatchMode>('compete');
  const [code, setCode] = useState('');
  const [match, setMatch] = useState<OnlineMatch | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [unsent, setUnsent] = useState<Outcome | null>(null);
  /** True once you leave your own fact card to look at the scores. */
  const [seenFact, setSeenFact] = useState(false);

  const online = backend.online;
  const me = match?.players.find((p) => p.id === user.id);
  const waiting = match?.status === 'waiting' || (match?.status === 'in_progress' && !!me?.done);
  const matchId = match?.id;

  useEffect(() => {
    if (!online || !matchId || !waiting) return;
    let stopped = false;
    const timer = setInterval(() => {
      online
        .get(matchId)
        .then((m) => {
          if (stopped) return;
          setMatch(m);
          setError(null);
        })
        .catch((e: Error) => !stopped && setError(e.message));
    }, POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [online, matchId, waiting]);

  const run = useCallback(async (action: () => Promise<OnlineMatch | null>) => {
    setError(null);
    setBusy(true);
    try {
      setMatch(await action());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }, []);

  const submit = useCallback(
    async (outcome: Outcome) => {
      if (!online || !matchId) return;
      setUnsent(null);
      setError(null);
      try {
        setMatch(await online.submit(matchId, outcome.moves, outcome.hintsUsed));
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not send your score');
        setUnsent(outcome);
      }
    },
    [online, matchId],
  );

  if (!online) return null;

  function leave() {
    run(async () => {
      await online!.leave(matchId!);
      return null;
    });
  }

  function reset() {
    setMatch(null);
    setSeenFact(false);
    setUnsent(null);
    setError(null);
  }

  if (!match) {
    return (
      <Screen>
        <ErrorText>{error}</ErrorText>
        <Card>
          <Title>Join a friend</Title>
          <Field label="Duel code" value={code} onChangeText={(t) => setCode(t.toUpperCase())} autoCapitalize="characters" autoCorrect={false} maxLength={6} placeholder="ABC234" />
          <Button label="Join" busy={busy} disabled={code.length !== 6} onPress={() => run(() => online.join(code))} />
        </Card>
        <Card>
          <Title>Or start a duel</Title>
          <GamePicker value={gameType} onChange={setGameType} />
          <View style={styles.wrap}>
            <Chip label="Compete" selected={mode === 'compete'} onPress={() => setMode('compete')} />
            <Chip label="Team up" selected={mode === 'collaborate'} onPress={() => setMode('collaborate')} />
          </View>
          <Body muted>{mode === 'compete' ? 'Same puzzle, highest points wins.' : 'Same puzzle, your points add up to a team score.'}</Body>
          <Button label="Create a duel" busy={busy} onPress={() => run(() => online.create(gameType, mode, scope, filter))} />
        </Card>
        <ScopeRow scope={scope} />
        <Card>
          <Title>Puzzle for your duel</Title>
          <PuzzleFilters game={gameType} scope={scope} filter={filter} onChange={setFilter} />
        </Card>
        <Button kind="ghost" label="Play on one phone instead" onPress={() => router.replace('/duel')} />
      </Screen>
    );
  }

  if (match.status === 'waiting') {
    const host = match.hostId === user.id;
    return (
      <Screen>
        <Card style={{ alignItems: 'center', paddingVertical: space(8) }}>
          <Body muted>Duel code</Body>
          <Text style={styles.code} selectable accessibilityLabel={`Duel code ${match.code.split('').join(' ')}`}>
            {match.code}
          </Text>
          <Body muted>Friends open Duel, then Duel online, and type this code.</Body>
        </Card>
        <Card>
          <Title>
            Players ({match.players.length} of {MAX_PLAYERS})
          </Title>
          {match.players.map((p) => (
            <Text key={p.id} style={styles.name}>
              {p.name}
              {p.id === match.hostId ? ' (host)' : ''}
            </Text>
          ))}
        </Card>
        <ErrorText>{error}</ErrorText>
        {host ? (
          <Button
            label={match.players.length < 2 ? 'Waiting for a friend to join' : 'Start'}
            disabled={match.players.length < 2}
            busy={busy}
            onPress={() => run(() => online.start(match.id))}
          />
        ) : (
          <Body muted>Waiting for the host to start.</Body>
        )}
        <Button kind="ghost" label={host ? 'Cancel duel' : 'Leave'} onPress={leave} />
      </Screen>
    );
  }

  if (match.status === 'cancelled') {
    return (
      <Screen>
        <Card>
          <Title>Duel cancelled</Title>
          <Body muted>The host closed this duel. No points were counted.</Body>
        </Card>
        <Button label="New duel" onPress={reset} />
        <Button kind="ghost" label="Home" onPress={() => router.back()} />
      </Screen>
    );
  }

  const puzzle = match.puzzle;

  if (puzzle && !seenFact && !me?.forfeited) {
    return (
      <Screen>
        <GameBoard puzzle={puzzle} onFinished={submit} onQuit={leave} />
        <ErrorText>{error}</ErrorText>
        {unsent ? <Button label="Send my score again" onPress={() => submit(unsent)} /> : null}
        {me?.done ? <Button label="See scores" onPress={() => setSeenFact(true)} /> : null}
      </Screen>
    );
  }

  const finished = match.status === 'finished';
  const best = Math.max(0, ...match.players.map((p) => p.points ?? 0));
  const team = match.players.reduce((sum, p) => sum + (p.points ?? 0), 0);
  return (
    <Screen>
      <Card>
        <Title>{!finished ? 'Waiting for the others' : match.mode === 'collaborate' ? `Team score: ${team}` : 'Results'}</Title>
        {match.players.map((p) => (
          <View key={p.id} style={styles.row}>
            <Text style={styles.name}>
              {finished && match.mode === 'compete' && best > 0 && p.points === best ? '\u{1F3C6} ' : ''}
              {p.name}
            </Text>
            <Text style={styles.points}>{p.forfeited ? 'Left' : p.done ? (p.points ?? '-') : 'Playing'}</Text>
          </View>
        ))}
        {finished && puzzle ? <Body muted>The answer was {solutionText(puzzle)}.</Body> : null}
        {!finished ? <Body muted>Anyone who hasn&apos;t finished 30 minutes after the start is counted out.</Body> : null}
      </Card>
      <ErrorText>{error}</ErrorText>
      {finished ? <Button label="New duel" onPress={reset} /> : null}
      <Button kind="ghost" label="Home" onPress={() => router.back()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  code: { fontSize: 40, fontWeight: '900', letterSpacing: 6, color: colors.navy, marginVertical: space(2) },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: space(1) },
  name: { fontSize: 16, fontWeight: '600', color: colors.text },
  points: { fontSize: 16, fontWeight: '800', color: colors.text },
});
