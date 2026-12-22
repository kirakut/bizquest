import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  CATEGORIES,
  HINT_PENALTY,
  allHints,
  bizWord,
  keyboardMarks,
  type BizWordPuzzle,
  type BizWordState,
  type LetterMark,
  type ScoreBreakdown,
} from '@bizquest/game-engine';

import { DIFFICULTY_LABEL } from '../config/labels';
import { colors, radius, space } from '../config/theme';
import { Body, Button, Card } from './ui';

export interface BizWordOutcome {
  state: BizWordState;
  score: ScoreBreakdown;
}

const ROWS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
const MARK_COLOR: Record<LetterMark, string> = { correct: colors.correct, present: colors.present, absent: colors.absent };

export function BizWordBoard({
  puzzle,
  onFinished,
  onQuit,
}: {
  puzzle: BizWordPuzzle;
  onFinished: (outcome: BizWordOutcome) => void;
  /** Shown as a "Give up" button while playing (used to cancel duels). */
  onQuit?: () => void;
}) {
  const [state, setState] = useState<BizWordState>(() => bizWord.start(puzzle, Date.now()));
  const [input, setInput] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [hints, setHints] = useState<string[]>([]);
  const reported = useRef(false);
  const totalHints = allHints(puzzle).length;

  useEffect(() => {
    if (state.status !== 'playing' && !reported.current) {
      reported.current = true;
      onFinished({ state, score: bizWord.score(state, puzzle) });
    }
  }, [state, puzzle, onFinished]);

  const playing = state.status === 'playing';
  const marks = keyboardMarks(state.guesses);

  function press(key: string) {
    if (!playing) return;
    setMessage(null);
    if (key === 'ENTER') {
      const result = bizWord.applyMove(state, puzzle, { type: 'guess', word: input }, Date.now());
      if (!result.ok) {
        setMessage(result.error);
        return;
      }
      setState(result.state);
      setInput('');
    } else if (key === 'DEL') {
      setInput((s) => s.slice(0, -1));
    } else if (input.length < state.wordLength) {
      setInput((s) => s + key);
    }
  }

  function takeHint() {
    const { state: next, hint } = bizWord.useHint(state, puzzle);
    if (hint) {
      setState(next);
      setHints((h) => [...h, hint]);
    }
  }

  const rows = Array.from({ length: state.maxGuesses }, (_, i) => {
    const g = state.guesses[i];
    if (g) return { letters: g.word.split(''), marks: g.marks };
    if (i === state.guesses.length && playing) return { letters: input.padEnd(state.wordLength).split(''), marks: null };
    return { letters: Array(state.wordLength).fill(' '), marks: null };
  });

  const score = !playing ? bizWord.score(state, puzzle) : null;

  return (
    <View style={{ gap: space(3) }}>
      <View style={styles.metaRow}>
        <Text style={styles.meta}>{state.wordLength} letters</Text>
        <Text style={styles.meta}>{CATEGORIES.find((c) => c.code === puzzle.category)?.name}</Text>
        <Text style={styles.meta}>{puzzle.sector}</Text>
        <Text style={styles.meta}>{DIFFICULTY_LABEL[puzzle.difficulty]}</Text>
      </View>

      <View style={styles.grid} accessibilityLabel="Guess grid">
        {rows.map((row, r) => (
          <View key={r} style={styles.row}>
            {row.letters.map((ch, c) => {
              const mark = row.marks?.[c];
              return (
                <View
                  key={c}
                  style={[
                    styles.tile,
                    state.wordLength === 7 && styles.tileSmall,
                    state.wordLength >= 8 && styles.tileTiny,
                    mark ? { backgroundColor: MARK_COLOR[mark], borderColor: MARK_COLOR[mark] } : ch.trim() ? styles.tileTyped : null,
                  ]}
                >
                  <Text style={[styles.tileText, mark && { color: colors.white }]}>{ch.trim()}</Text>
                </View>
              );
            })}
          </View>
        ))}
      </View>

      {message ? <Text style={styles.message}>{message}</Text> : null}

      {hints.length > 0 ? (
        <View style={styles.hint}>
          {hints.map((h, i) => (
            <Text key={i} style={styles.hintText}>
              {i + 1}. {h}
            </Text>
          ))}
        </View>
      ) : null}

      {playing ? (
        <>
          <View style={styles.actions}>
            <View style={{ flex: 1 }}>
              <Button
                kind="ghost"
                label={hints.length < totalHints ? `Hint ${hints.length + 1} of ${totalHints} (-${HINT_PENALTY})` : 'No more hints'}
                onPress={takeHint}
                disabled={hints.length >= totalHints}
              />
            </View>
            {onQuit ? (
              <View style={{ flex: 1 }}>
                <Button kind="ghost" label="Give up" onPress={onQuit} />
              </View>
            ) : null}
          </View>
          <View style={styles.keyboard}>
            {ROWS.map((row, i) => (
              <View key={row} style={styles.keyRow}>
                {i === 2 ? <Key label="ENTER" wide onPress={() => press('ENTER')} /> : null}
                {row.split('').map((k) => (
                  <Key key={k} label={k} mark={marks[k]} onPress={() => press(k)} />
                ))}
                {i === 2 ? <Key label={'\u232B'} wide onPress={() => press('DEL')} /> : null}
              </View>
            ))}
          </View>
        </>
      ) : (
        <Card>
          <Text style={styles.resultTitle}>{state.status === 'won' ? 'Solved!' : `The word was ${puzzle.answer}`}</Text>
          {score ? (
            <Body muted>
              {score.total} points ({score.base} base + {score.speedBonus} speed - {score.hintPenalty} hints)
            </Body>
          ) : null}
          <View style={styles.fact}>
            <Text style={styles.factLabel}>Did you know?</Text>
            <Body>{puzzle.fact}</Body>
          </View>
        </Card>
      )}
    </View>
  );
}

function Key({ label, mark, wide, onPress }: { label: string; mark?: LetterMark; wide?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label === '\u232B' ? 'Delete' : label}
      style={({ pressed }) => [
        styles.key,
        wide && styles.keyWide,
        mark && { backgroundColor: MARK_COLOR[mark] },
        pressed && { opacity: 0.7 },
      ]}
    >
      <Text style={[styles.keyText, wide && { fontSize: 12 }, mark && { color: colors.white }]}>{label}</Text>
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
    textTransform: 'capitalize',
  },
  grid: { gap: 6, alignItems: 'center' },
  row: { flexDirection: 'row', gap: 6 },
  tile: {
    width: 52,
    height: 52,
    borderWidth: 2,
    borderColor: colors.border,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
  },
  tileSmall: { width: 44, height: 44 },
  tileTiny: { width: 38, height: 38 },
  tileTyped: { borderColor: colors.navy },
  tileText: { fontSize: 24, fontWeight: '800', color: colors.text },
  message: { textAlign: 'center', color: colors.danger, fontWeight: '600' },
  hint: { backgroundColor: '#FFF6D6', borderRadius: radius.md, padding: space(3), gap: space(1) },
  hintText: { color: colors.text, fontSize: 14 },
  actions: { flexDirection: 'row', gap: space(2) },
  keyboard: { gap: 6 },
  keyRow: { flexDirection: 'row', justifyContent: 'center', gap: 4 },
  key: {
    flex: 1,
    maxWidth: 36,
    height: 50,
    borderRadius: radius.sm,
    backgroundColor: '#E3E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyWide: { maxWidth: 58, flex: 1.6 },
  keyText: { fontSize: 15, fontWeight: '700', color: colors.text },
  resultTitle: { fontSize: 22, fontWeight: '800', color: colors.text },
  fact: { backgroundColor: colors.bg, borderRadius: radius.md, padding: space(3), gap: space(1) },
  factLabel: { fontWeight: '700', color: colors.navySoft },
});
