import { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { dayKey, practicePuzzle, scopeLabel, solutionText, type AnyPuzzle } from '@bizquest/game-engine';

import type { Outcome } from '../../components/boardKit';
import { GameBoard } from '../../components/GameBoard';
import { Body, Button, Card, ErrorText, Loading, Screen } from '../../components/ui';
import { colors } from '../../config/theme';
import { catalogEntry } from '../../games/catalog';
import { backend, type GameResult } from '../../services';
import { GUEST_GAMES, guestStatus, recordGuestRound, type GuestStatus } from '../../services/guest';
import { usePuzzles } from '../../state/content';
import { usePrefs } from '../../state/prefs';
import { useSession } from '../../state/session';

type Mode = 'daily' | 'practice';

export default function PlayScreen() {
  const { user } = useSession();
  const { scope, filter } = usePrefs();
  const { mode: modeParam, game: gameParam } = useLocalSearchParams<{ mode?: string; game?: string }>();
  const game = catalogEntry(gameParam);
  const puzzles = usePuzzles(game.id);
  // Guests only practise: a daily puzzle needs an account to count once.
  const mode: Mode = user && modeParam !== 'practice' ? 'daily' : 'practice';
  const [puzzle, setPuzzle] = useState<AnyPuzzle | null>(null);
  const [exact, setExact] = useState(true);
  const [already, setAlready] = useState<GameResult | null>(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** A finished round whose score hasn't reached the backend yet. */
  const [unsaved, setUnsaved] = useState<Outcome | null>(null);
  const [round, setRound] = useState(0);
  const [guest, setGuest] = useState<GuestStatus | null>(null);
  const userId = user?.id;
  // The day follows the player's home country, so it changes at their midnight.
  const today = dayKey(new Date(), user?.region);

  useEffect(() => {
    let cancelled = false;
    setSaved(false);
    setUnsaved(null);
    setError(null);
    (async () => {
      if (mode === 'daily') {
        const existing = (await backend.dailyResults(today)).find((r) => r.gameType === game.id) ?? null;
        if (cancelled) return;
        setAlready(existing);
        // Once played, show the puzzle that was actually played today (it may have been retired since).
        const next = existing ? (puzzles.find((p) => p.id === existing.puzzleId) ?? null) : await backend.dailyPuzzle(game.id, scope, today);
        if (cancelled) return;
        setPuzzle(next);
      } else {
        const status = userId ? null : await guestStatus();
        const playedIds = status ? status.playedIds : await backend.playedPuzzleIds(game.id);
        if (cancelled) return;
        setGuest(status);
        const pick = practicePuzzle(puzzles, scope, filter, playedIds);
        setPuzzle(pick.puzzle);
        setExact(pick.exact);
      }
    })().catch((e) => {
      if (!cancelled) setError(e instanceof Error ? e.message : 'Something went wrong');
    });
    return () => {
      cancelled = true;
    };
    // Choices can't change while this screen is open, and a refreshed puzzle bank must not swap the puzzle mid-round.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, game.id, userId, today, round]);

  const save = useCallback(
    async (outcome: Outcome) => {
      setError(null);
      setUnsaved(null);
      try {
        const result = { ...outcome, mode, dayKey: mode === 'daily' ? today : undefined };
        if (userId) await backend.recordResult(result);
        else setGuest(await recordGuestRound(result));
        setSaved(true);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not save your score');
        setUnsaved(outcome);
      }
    },
    [mode, today, userId],
  );

  const title = <Stack.Screen options={{ title: game.name }} />;

  if (mode === 'daily' && already) {
    return (
      <Screen>
        {title}
        <Card>
          <Text style={{ fontSize: 20, fontWeight: '800', color: colors.text }}>{already.won ? 'Solved today' : 'Not solved today'}</Text>
          <Body muted>
            {already.points} points.{puzzle ? ` The answer was ${solutionText(puzzle)}.` : ''}
          </Body>
          {puzzle ? <Body>{puzzle.fact}</Body> : null}
        </Card>
        <Button label="Practice instead" onPress={() => router.replace({ pathname: '/play/practice', params: { game: game.id } })} />
        <Button kind="ghost" label="Home" onPress={() => router.back()} />
      </Screen>
    );
  }

  if (!puzzle) {
    if (!error) {
      return (
        <>
          {title}
          <Loading />
        </>
      );
    }
    return (
      <Screen>
        {title}
        <Card>
          <ErrorText>{error}</ErrorText>
          <Button label="Try again" onPress={() => setRound((r) => r + 1)} />
        </Card>
      </Screen>
    );
  }

  const freeGamesOver = !userId && guest?.gamesLeft === 0;
  // No new round once the free games are used. The last finished round stays on screen with its fact.
  if (freeGamesOver && !saved) {
    return (
      <Screen>
        {title}
        <SignUpCard points={guest.points} />
      </Screen>
    );
  }

  return (
    <Screen>
      {title}
      <Text style={{ textAlign: 'center', fontWeight: '700', color: colors.muted }}>
        {mode === 'daily' ? `Daily puzzle · ${today}` : userId ? 'Practice' : `Free games left: ${guest?.gamesLeft ?? GUEST_GAMES}`} ·{' '}
        {scopeLabel(scope)}
      </Text>
      {!exact ? (
        <Text style={{ textAlign: 'center', color: colors.muted, fontSize: 13 }}>
          Nothing matched all your choices here, so this is the closest puzzle.
        </Text>
      ) : null}
      <GameBoard key={puzzle.id + round} puzzle={puzzle} onFinished={save} />
      <ErrorText>{error}</ErrorText>
      {unsaved ? <Button label="Save my score again" onPress={() => save(unsaved)} /> : null}
      {saved && freeGamesOver ? <SignUpCard points={guest.points} /> : null}
      {saved && !freeGamesOver ? (
        <View style={{ gap: 12 }}>
          <Button
            label={mode === 'daily' ? 'Play a practice round' : game.id === 'quiz' ? 'Next question' : 'Next puzzle'}
            onPress={() => (mode === 'practice' ? setRound((r) => r + 1) : router.replace({ pathname: '/play/practice', params: { game: game.id } }))}
          />
          {mode === 'practice' ? <Button kind="ghost" label="Change game or topic" onPress={() => router.back()} /> : null}
          <Button kind="ghost" label={userId ? 'Home' : 'Create a free account'} onPress={() => router.dismissAll()} />
        </View>
      ) : null}
    </Screen>
  );
}

function SignUpCard({ points }: { points: number }) {
  return (
    <Card>
      <Text style={{ fontSize: 20, fontWeight: '800', color: colors.text }}>That was your last free game</Text>
      <Body>
        Create a free account to keep playing.{points > 0 ? ` Your ${points} points come with you.` : ''} You also get a daily puzzle in every
        game, duels with friends and the leaderboard.
      </Body>
      <Button label="Create a free account" onPress={() => router.dismissTo('/login')} />
    </Card>
  );
}
