import { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { dayKey, practicePuzzle, scopeLabel, type BizWordPuzzle } from '@bizquest/game-engine';

import { BizWordBoard, type BizWordOutcome } from '../../components/BizWordBoard';
import { Body, Button, Card, ErrorText, Loading, Screen } from '../../components/ui';
import { colors } from '../../config/theme';
import { backend, type GameResult } from '../../services';
import { usePuzzles } from '../../state/content';
import { usePrefs } from '../../state/prefs';
import { useUser } from '../../state/session';

type Mode = 'daily' | 'practice';

export default function BizWordScreen() {
  const user = useUser();
  const { scope, filter } = usePrefs();
  const puzzles = usePuzzles();
  const { mode: modeParam } = useLocalSearchParams<{ mode?: string }>();
  const mode: Mode = modeParam === 'practice' ? 'practice' : 'daily';
  const [puzzle, setPuzzle] = useState<BizWordPuzzle | null>(null);
  const [exact, setExact] = useState(true);
  const [already, setAlready] = useState<GameResult | null>(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** A finished round whose score hasn't reached the backend yet. */
  const [unsaved, setUnsaved] = useState<BizWordOutcome | null>(null);
  const [round, setRound] = useState(0);
  // The day follows the player's home country, so it changes at their midnight.
  const today = dayKey(new Date(), user.region);

  useEffect(() => {
    let cancelled = false;
    setSaved(false);
    setUnsaved(null);
    setError(null);
    (async () => {
      if (mode === 'daily') {
        const existing = await backend.dailyResult(today, 'bizword');
        if (cancelled) return;
        setAlready(existing);
        // Once played, show the puzzle that was actually played today (it may have been retired since).
        const next = existing ? (puzzles.find((p) => p.id === existing.puzzleId) ?? null) : await backend.dailyPuzzle(scope, today);
        if (cancelled) return;
        setPuzzle(next);
      } else {
        const playedIds = await backend.playedPuzzleIds('bizword');
        if (cancelled) return;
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
    // filter is an object; depend on its parts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, scope, filter.length, filter.difficulty, today, round]);

  const save = useCallback(
    async ({ state, score }: BizWordOutcome) => {
      setError(null);
      setUnsaved(null);
      try {
        await backend.recordResult({
          gameType: 'bizword',
          puzzleId: state.puzzleId,
          mode,
          dayKey: mode === 'daily' ? today : undefined,
          won: state.status === 'won',
          words: state.guesses.map((g) => g.word),
          hintsUsed: state.hintsUsed,
          points: score.total,
          durationMs: (state.finishedAt ?? Date.now()) - state.startedAt,
        });
        setSaved(true);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not save your score');
        setUnsaved({ state, score });
      }
    },
    [mode, today],
  );

  if (mode === 'daily' && already) {
    return (
      <Screen>
        <Card>
          <Text style={{ fontSize: 20, fontWeight: '800', color: colors.text }}>
            {already.won ? `Solved in ${already.guesses} guesses` : 'Not solved today'}
          </Text>
          <Body muted>
            {already.points} points.{puzzle ? ` The word was ${puzzle.answer}.` : ''}
          </Body>
          {puzzle ? <Body>{puzzle.fact}</Body> : null}
        </Card>
        <Button label="Practice instead" onPress={() => router.replace('/play/practice')} />
        <Button kind="ghost" label="Home" onPress={() => router.back()} />
      </Screen>
    );
  }

  if (!puzzle) {
    if (!error) return <Loading />;
    return (
      <Screen>
        <Card>
          <ErrorText>{error}</ErrorText>
          <Button label="Try again" onPress={() => setRound((r) => r + 1)} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen>
      <Text style={{ textAlign: 'center', fontWeight: '700', color: colors.muted }}>
        {mode === 'daily' ? `Daily puzzle · ${today}` : 'Practice'} · {scopeLabel(scope)}
      </Text>
      {!exact ? (
        <Text style={{ textAlign: 'center', color: colors.muted, fontSize: 13 }}>
          Nothing matched all your choices here, so this is the closest puzzle.
        </Text>
      ) : null}
      <BizWordBoard key={puzzle.id + round} puzzle={puzzle} onFinished={save} />
      <ErrorText>{error}</ErrorText>
      {unsaved ? <Button label="Save my score again" onPress={() => save(unsaved)} /> : null}
      {saved ? (
        <View style={{ gap: 12 }}>
          <Button
            label={mode === 'practice' ? 'Next puzzle' : 'Play a practice round'}
            onPress={() => (mode === 'practice' ? setRound((r) => r + 1) : router.replace('/play/practice'))}
          />
          {mode === 'practice' ? <Button kind="ghost" label="Change letters or difficulty" onPress={() => router.back()} /> : null}
          <Button kind="ghost" label="Home" onPress={() => router.dismissAll()} />
        </View>
      ) : null}
    </Screen>
  );
}
