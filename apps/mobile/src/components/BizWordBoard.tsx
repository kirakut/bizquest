import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  HINT_PENALTY,
  allHints,
  bizWord,
  keyboardMarks,
  type BizWordPuzzle,
  type LetterMark,
} from '@bizquest/game-engine';

import { colors, radius, space } from '../config/theme';
import { HintList, HintRow, Message, PuzzleMeta, ResultCard, useRound, type BoardProps } from './boardKit';

const ROWS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
const MARK_COLOR: Record<LetterMark, string> = { correct: colors.correct, present: colors.present, absent: colors.absent };

export function BizWordBoard({ puzzle, onFinished, onQuit }: BoardProps<BizWordPuzzle>) {
  const { state, playing, message, setMessage, hints, move, takeHint, score } = useRound(bizWord, puzzle, onFinished);
  const [input, setInput] = useState('');
  const totalHints = allHints(puzzle).length;
  const marks = keyboardMarks(state.guesses);

  function press(key: string) {
    if (!playing) return;
    setMessage(null);
    if (key === 'ENTER') {
      if (move({ type: 'guess', word: input })) setInput('');
    } else if (key === 'DEL') {
      setInput((s) => s.slice(0, -1));
    } else if (input.length < state.wordLength) {
      setInput((s) => s + key);
    }
  }

  const rows = Array.from({ length: state.maxGuesses }, (_, i) => {
    const g = state.guesses[i];
    if (g) return { letters: g.word.split(''), marks: g.marks };
    if (i === state.guesses.length && playing) return { letters: input.padEnd(state.wordLength).split(''), marks: null };
    return { letters: Array(state.wordLength).fill(' '), marks: null };
  });

  return (
    <View style={{ gap: space(3) }}>
      <PuzzleMeta puzzle={puzzle} first={`${state.wordLength} letters`} />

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

      <Message>{message}</Message>
      <HintList hints={hints} />

      {playing ? (
        <>
          <HintRow
            label={hints.length < totalHints ? `Hint ${hints.length + 1} of ${totalHints} (-${HINT_PENALTY})` : 'No more hints'}
            disabled={hints.length >= totalHints}
            onHint={takeHint}
            onQuit={onQuit}
          />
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
        <ResultCard title={state.status === 'won' ? 'Solved!' : `The word was ${puzzle.answer}`} score={score} fact={puzzle.fact} />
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
});
