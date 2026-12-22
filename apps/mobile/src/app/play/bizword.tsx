import { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { BIZWORD_PUZZLES, dailyPuzzle, dayKey, practicePuzzle, scopeLabel, type BizWordPuzzle } from '@bizquest/game-engine';

import { BizWordBoard, type BizWordOutcome } from '../../components/BizWordBoard';
import { Body, Button, Card, ErrorText, Loading, Screen } from '../../components/ui';
import { colors } from '../../config/theme';
import { backend, type GameResult } from '../../services';
import { usePrefs } from '../../state/prefs';
import { useUser } from '../../state/session';

type Mode = 'daily' | 'practice';

export default function BizWordScreen() {
  const user = useUser();
  const { scope, filter } = usePrefs();
  const { mode: modeParam } = useLocalSearchParams<{ mode?: string }>();
  const mode: Mode = modeParam === 'practice' ? 'practice' : 'daily';
  const [puzzle, setPuzzle] = useState<BizWordPuzzle | null>(null);
  const [exact, setExact] = useState(true);
  const [already, setAlready] = useState<GameResult | null>(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  // The day follows the player's home country, so it changes at their midnight.
  const today = dayKey(new Date(), user.region);

  useEffect(() => {
    let cancelled = false;
    setSaved(false);
    setError(null);
    (async () => {
      if (mode === 'daily') {
        const existing = await backend.dailyResult(today, 'bizword');
        if (cancelled) return;
        setAlready(existing);
        // Once played, show the puzzle that was actually played today.
        const played = existing ? BIZWORD_PUZZLES.find((p) => p.id === existing.puzzleId) : null;
        setPuzzle(played ?? dailyPuzzle(BIZWORD_PUZZLES, scope, today));
      } else {
        const playedIds = await backend.playedPuzzleIds('bizword');
        if (cancelled) return;
        const pick = practicePuzzle(BIZWORD_PUZZLES, scope, filter, playedIds);
        setPuzzle(pick.puzzle);
        setExact(pick.exact);
      }
    })().catch((e) => setError(String(e)));
    return () => {
      cancelled = true;
    };
    // filter is an object; depend on its parts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, scope, filter.length, filter.difficulty, today, round]);

  const onFinished = useCallback(
    async ({ state, score }: BizWordOutcome) => {
      try {
        await backend.recordResult({
          gameType: 'bizword',
          puzzleId: state.puzzleId,
          mode,
          dayKey: mode === 'daily' ? today : undefined,
          won: state.status === 'won',
          guesses: state.guesses.length,
          hintsUsed: state.hintsUsed,
          points: score.total,
          durationMs: (state.finishedAt ?? Date.now()) - state.startedAt,
        });
        setSaved(true);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not save your score');
      }
    },
    [mode, today],
  );

  if (!puzzle) return <Loading />;

  if (mode === 'daily' && already) {
    return (
      <Screen>
        <Card>
          <Text style={{ fontSize: 20, fontWeight: '800', color: colors.text }}>
            {already.won ? `Solved in ${already.guesses} guesses` : 'Not solved today'}
          </Text>
          <Body muted>
            {already.points} points. The word was {puzzle.answer}.
          </Body>
          <Body>{puzzle.fact}</Body>
        </Card>
        <Button label="Practice instead" onPress={() => router.replace('/play/practice')} />
        <Button kind="ghost" label="Home" onPress={() => router.back()} />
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
      <BizWordBoard key={puzzle.id + round} puzzle={puzzle} onFinished={onFinished} />
      <ErrorText>{error}</ErrorText>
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
