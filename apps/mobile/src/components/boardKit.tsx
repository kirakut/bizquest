import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CATEGORIES, type GamePlugin, type GameStateBase, type PuzzleBase } from '@bizquest/game-engine';

import { DIFFICULTY_LABEL } from '../config/labels';
import { colors, radius, space } from '../config/theme';
import type { GameResultInput } from '../services';
import { Body, Button, Card } from './ui';

/** Parts every game board shares: running the rules, hints, and the result card. */

/** A finished round, ready to save. */
export type Outcome = Omit<GameResultInput, 'mode' | 'dayKey'>;

export interface BoardProps<P> {
  puzzle: P;
  onFinished: (outcome: Outcome) => void;
  /** Shown as a "Give up" button while playing (used to cancel duels). */
  onQuit?: () => void;
}

export function useRound<P extends PuzzleBase, S extends GameStateBase, M>(
  plugin: GamePlugin<P, S, M>,
  puzzle: P,
  onFinished: (outcome: Outcome) => void,
) {
  const [state, setState] = useState<S>(() => plugin.start(puzzle, Date.now()));
  const [message, setMessage] = useState<string | null>(null);
  const [hints, setHints] = useState<string[]>([]);
  const reported = useRef(false);
  const playing = state.status === 'playing';

  useEffect(() => {
    if (playing || reported.current) return;
    reported.current = true;
    onFinished({
      gameType: state.gameType,
      puzzleId: state.puzzleId,
      won: state.status === 'won',
      moves: plugin.log(state),
      hintsUsed: state.hintsUsed,
      points: plugin.score(state, puzzle).total,
      durationMs: (state.finishedAt ?? Date.now()) - state.startedAt,
    });
  }, [playing, state, plugin, puzzle, onFinished]);

  /** Returns whether the move was allowed. */
  function move(m: M): boolean {
    const result = plugin.applyMove(state, puzzle, m, Date.now());
    setMessage(result.ok ? null : result.error);
    if (result.ok) setState(result.state);
    return result.ok;
  }

  function takeHint() {
    const next = plugin.useHint(state, puzzle);
    if (next.hint === null) return;
    setMessage(null);
    setState(next.state);
    setHints((h) => [...h, next.hint!]);
  }

  return { state, playing, message, setMessage, hints, move, takeHint, score: playing ? null : plugin.score(state, puzzle) };
}

export function PuzzleMeta({ puzzle, first }: { puzzle: PuzzleBase; first?: string }) {
  const parts = [first, CATEGORIES.find((c) => c.code === puzzle.category)?.name, puzzle.sector, DIFFICULTY_LABEL[puzzle.difficulty]];
  return (
    <View style={styles.metaRow}>
      {parts.filter(Boolean).map((p) => (
        <Text key={p} style={styles.meta}>{p}</Text>
      ))}
    </View>
  );
}

export function Message({ children }: { children: ReactNode }) {
  return children ? (
    <Text accessibilityLiveRegion="polite" style={styles.message}>
      {children}
    </Text>
  ) : null;
}

export function HintList({ hints }: { hints: string[] }) {
  if (hints.length === 0) return null;
  return (
    <View style={styles.hint}>
      {hints.map((h, i) => (
        <Text key={i} style={styles.hintText}>
          {hints.length > 1 ? `${i + 1}. ` : ''}
          {h}
        </Text>
      ))}
    </View>
  );
}

export function HintRow({ label, disabled, onHint, onQuit }: { label: string; disabled: boolean; onHint: () => void; onQuit?: () => void }) {
  return (
    <View style={styles.actions}>
      <View style={{ flex: 1 }}>
        <Button kind="ghost" label={label} onPress={onHint} disabled={disabled} />
      </View>
      {onQuit ? (
        <View style={{ flex: 1 }}>
          <Button kind="ghost" label="Give up" onPress={onQuit} />
        </View>
      ) : null}
    </View>
  );
}

export function ResultCard({ title, score, fact }: { title: string; score: { total: number; base: number; speedBonus: number; hintPenalty: number } | null; fact: string }) {
  return (
    <Card>
      <Text style={styles.resultTitle}>{title}</Text>
      {score ? (
        <Body muted>
          {score.total} points ({score.base} base + {score.speedBonus} speed - {score.hintPenalty} hints)
        </Body>
      ) : null}
      <View style={styles.fact}>
        <Text style={styles.factLabel}>Did you know?</Text>
        <Body>{fact}</Body>
      </View>
    </Card>
  );
}

export type OptionMark = 'right' | 'wrong' | 'out';

/** One answer to tap. The mark is also written out, so colour is never the only sign. */
export function OptionButton({ label, mark, disabled, onPress }: { label: string; mark?: OptionMark; disabled?: boolean; onPress: () => void }) {
  const solid = mark === 'right' || mark === 'wrong';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={mark === 'right' ? `${label}, right` : mark === 'wrong' ? `${label}, wrong` : label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.option,
        mark === 'right' && { backgroundColor: colors.correct, borderColor: colors.correct },
        mark === 'wrong' && { backgroundColor: colors.danger, borderColor: colors.danger },
        mark === 'out' && { opacity: 0.35 },
        pressed && { opacity: 0.8 },
      ]}
    >
      <Text style={[styles.optionText, solid && { color: colors.white }]}>{label}</Text>
      {solid ? <Text style={[styles.optionText, { color: colors.white }]}>{mark === 'right' ? '\u2713' : '\u2715'}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2), justifyContent: 'center' },
  meta: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.muted,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingHorizontal: space(2),
    paddingVertical: 2,
  },
  message: { textAlign: 'center', color: colors.danger, fontWeight: '600' },
  hint: { backgroundColor: '#FFF6D6', borderRadius: radius.md, padding: space(3), gap: space(1) },
  hintText: { color: colors.text, fontSize: 14 },
  actions: { flexDirection: 'row', gap: space(2) },
  resultTitle: { fontSize: 22, fontWeight: '800', color: colors.text },
  fact: { backgroundColor: colors.bg, borderRadius: radius.md, padding: space(3), gap: space(1) },
  factLabel: { fontWeight: '700', color: colors.navySoft },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space(2),
    minHeight: 52,
    paddingHorizontal: space(4),
    paddingVertical: space(3),
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  optionText: { flexShrink: 1, fontSize: 16, fontWeight: '700', color: colors.text },
});
