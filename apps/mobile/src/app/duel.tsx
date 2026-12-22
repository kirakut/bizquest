import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import {
  MAX_PLAYERS,
  cancelMatch,
  createMatch,
  currentPlayer,
  matchResult,
  practicePuzzle,
  startMatch,
  submitTurn,
  validateUsername,
  type BizWordPuzzle,
  type Match,
  type MatchMode,
} from '@bizquest/game-engine';

import { BizWordBoard, type BizWordOutcome } from '../components/BizWordBoard';
import { GamePicker, PuzzleFilters, ScopeRow } from '../components/Pickers';
import { Body, Button, Card, Chip, ErrorText, Field, Screen, Title } from '../components/ui';
import { colors, space } from '../config/theme';
import { backend } from '../services';
import { usePuzzles } from '../state/content';
import { usePrefs } from '../state/prefs';
import { useUser } from '../state/session';

/**
 * Pass-and-play duel: everyone solves the same puzzle on one phone, in turn.
 * Uses the shared match rules from the game engine. Duels between phones are in
 * duel-online.tsx.
 */
type Phase = 'setup' | 'handoff' | 'playing' | 'over';

export default function DuelScreen() {
  const user = useUser();
  const puzzles = usePuzzles();
  const { scope, filter, setFilter } = usePrefs();
  const [names, setNames] = useState<string[]>([user.username, '']);
  const [mode, setMode] = useState<MatchMode>('compete');
  const [gameType, setGameType] = useState('bizword');
  const [match, setMatch] = useState<Match | null>(null);
  const [phase, setPhase] = useState<Phase>('setup');
  const [error, setError] = useState<string | null>(null);
  const [puzzle, setPuzzle] = useState<BizWordPuzzle | null>(null);
  /** Who is holding the phone right now. Stays set after their turn so they can read the fact card. */
  const [activeId, setActiveId] = useState<string | null>(null);

  function start() {
    const cleaned = names.map((n) => n.trim());
    const bad = cleaned.map((n) => validateUsername(n)).find(Boolean);
    if (bad) return setError(`Player names: ${bad}`);
    if (new Set(cleaned.map((n) => n.toLowerCase())).size !== cleaned.length) return setError('Each player needs a different name');
    const p = practicePuzzle(puzzles, scope, filter, new Set()).puzzle;
    const m = createMatch({
      id: `local-${Date.now()}`,
      gameType,
      puzzleId: p.id,
      mode,
      players: cleaned.map((name, i) => ({ id: i === 0 ? user.id : `guest-${i}`, name })),
      now: Date.now(),
    });
    setError(null);
    setPuzzle(p);
    setMatch(startMatch(m));
    setPhase('handoff');
  }

  const onFinished = useCallback(
    ({ state, score }: BizWordOutcome) => {
      if (!match || !activeId) return;
      if (activeId === user.id) {
        backend
          .recordResult({
            gameType: match.gameType,
            puzzleId: match.puzzleId,
            mode: 'duel',
            won: state.status === 'won',
            words: state.guesses.map((g) => g.word),
            hintsUsed: state.hintsUsed,
            points: score.total,
            durationMs: (state.finishedAt ?? Date.now()) - state.startedAt,
          })
          .catch(() => undefined);
      }
      setMatch(submitTurn(match, activeId, score.total));
    },
    [match, activeId, user.id],
  );

  function cancel() {
    if (!match) return;
    setMatch(cancelMatch(match, activeId ?? currentPlayer(match)?.id ?? user.id));
    setPhase('over');
  }

  if (phase === 'setup') {
    return (
      <Screen>
        {backend.online ? (
          <Card style={{ backgroundColor: colors.navy, borderColor: colors.navy }}>
            <Text style={styles.online}>Friend on another phone?</Text>
            <Button kind="secondary" label="Duel online" onPress={() => router.replace('/duel-online')} />
          </Card>
        ) : null}
        <Card>
          <Title>Game</Title>
          <GamePicker value={gameType} onChange={setGameType} onUnavailable={(name) => setError(`${name} is coming soon`)} />
        </Card>
        <ScopeRow scope={scope} />
        <Card>
          <Title>Puzzle</Title>
          <PuzzleFilters scope={scope} filter={filter} onChange={setFilter} />
        </Card>
        <Card>
          <Title>How to play</Title>
          <View style={styles.wrap}>
            <Chip label="Compete" selected={mode === 'compete'} onPress={() => setMode('compete')} />
            <Chip label="Team up" selected={mode === 'collaborate'} onPress={() => setMode('collaborate')} />
          </View>
          <Body muted>
            {mode === 'compete' ? 'Same puzzle, highest points wins.' : 'Same puzzle, your points add up to a team score.'}
          </Body>
        </Card>
        <Card>
          <Title>Players</Title>
          {names.map((n, i) => (
            <Field
              key={i}
              label={i === 0 ? 'Player 1 (you)' : `Player ${i + 1}`}
              value={n}
              editable={i !== 0}
              onChangeText={(t) => setNames((all) => all.map((x, j) => (j === i ? t : x)))}
              autoCapitalize="none"
              placeholder="Name"
            />
          ))}
          <View style={styles.wrap}>
            {names.length < MAX_PLAYERS ? <Chip label="+ Add player" onPress={() => setNames((a) => [...a, ''])} /> : null}
            {names.length > 2 ? <Chip label="- Remove" onPress={() => setNames((a) => a.slice(0, -1))} /> : null}
          </View>
        </Card>
        <ErrorText>{error}</ErrorText>
        <Button label="Start duel" onPress={start} />
      </Screen>
    );
  }

  if (!match || !puzzle) return null;

  if (phase === 'over') {
    const result = matchResult(match);
    return (
      <Screen>
        <Card>
          <Title>{match.status === 'cancelled' ? 'Match cancelled' : match.mode === 'collaborate' ? `Team score: ${result?.teamPoints}` : 'Results'}</Title>
          {match.status === 'cancelled' ? (
            <Body muted>{match.players.find((p) => p.id === match.cancelledBy)?.name} cancelled the match. No points awarded.</Body>
          ) : null}
          {match.players.map((p) => (
            <View key={p.id} style={styles.resultRow}>
              <Text style={styles.resultName}>
                {result?.winnerIds.includes(p.id) && match.mode === 'compete' ? '\u{1F3C6} ' : ''}
                {p.name}
              </Text>
              <Text style={styles.resultPts}>{p.points ?? '-'}</Text>
            </View>
          ))}
          <Body muted>The word was {puzzle.answer}.</Body>
        </Card>
        <Button
          label="New duel"
          onPress={() => {
            setMatch(null);
            setActiveId(null);
            setPhase('setup');
          }}
        />
        <Button kind="ghost" label="Home" onPress={() => router.back()} />
      </Screen>
    );
  }

  if (phase === 'handoff') {
    const next = currentPlayer(match)!;
    return (
      <Screen>
        <Card style={{ alignItems: 'center', paddingVertical: space(10) }}>
          <Text style={styles.handoff}>Pass the phone to</Text>
          <Text style={styles.handoffName}>{next.name}</Text>
          <Body muted>No peeking, everyone else!</Body>
        </Card>
        <Button
          label={`I'm ${next.name}, start`}
          onPress={() => {
            setActiveId(next.id);
            setPhase('playing');
          }}
        />
        <Button kind="danger" label="Cancel match" onPress={cancel} />
      </Screen>
    );
  }

  const player = match.players.find((p) => p.id === activeId)!;
  const turnDone = player.points !== null;

  return (
    <Screen>
      <Text style={styles.turn}>{player.name}&apos;s turn</Text>
      <BizWordBoard key={player.id} puzzle={puzzle} onFinished={onFinished} onQuit={cancel} />
      {turnDone ? (
        <Button
          label={match.status === 'finished' ? 'See results' : 'Next player'}
          onPress={() => setPhase(match.status === 'finished' ? 'over' : 'handoff')}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  handoff: { fontSize: 16, color: colors.muted },
  handoffName: { fontSize: 32, fontWeight: '900', color: colors.navy, marginVertical: space(2) },
  online: { color: colors.white, fontSize: 16, fontWeight: '700' },
  turn: { textAlign: 'center', fontWeight: '800', fontSize: 16, color: colors.navy },
  resultRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: space(1) },
  resultName: { fontSize: 16, fontWeight: '600', color: colors.text },
  resultPts: { fontSize: 16, fontWeight: '800', color: colors.text },
});
