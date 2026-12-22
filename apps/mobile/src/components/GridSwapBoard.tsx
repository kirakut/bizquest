import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { HOLES, LETTER_PENALTY, MAX_LETTER_HINTS, MAX_SWAPS, gridMarks, gridSwap, weave, type GridPuzzle } from '@bizquest/game-engine';

import { colors, radius, space } from '../config/theme';
import { HintList, HintRow, Message, PuzzleMeta, ResultCard, useRound, type BoardProps } from './boardKit';
import { Body } from './ui';

const ROWS = [0, 1, 2, 3, 4];

/** Tap one letter, then another, to swap them. */
export function GridSwapBoard({ puzzle, onFinished, onQuit }: BoardProps<GridPuzzle>) {
  const { state, playing, message, hints, move, takeHint, score } = useRound(gridSwap, puzzle, onFinished);
  const [picked, setPicked] = useState<number | null>(null);
  const cells = state.status === 'lost' ? weave(puzzle.words)! : state.cells;
  const marks = gridMarks(state.cells, puzzle);
  const left = MAX_SWAPS - state.swaps.length;

  function tap(cell: number) {
    if (picked === null) return setPicked(cell);
    if (picked !== cell) move({ type: 'swap', a: picked, b: cell });
    setPicked(null);
  }

  return (
    <View style={{ gap: space(3) }}>
      <PuzzleMeta puzzle={puzzle} first={playing ? `${left} ${left === 1 ? 'swap' : 'swaps'} left` : undefined} />
      {playing && state.swaps.length === 0 ? (
        <Body muted>
          Three words go across and three go down. Tap two letters to swap them. Green is in the right place. Yellow belongs somewhere else in
          that word.
        </Body>
      ) : null}
      <View style={styles.grid}>
        {ROWS.map((r) => (
          <View key={r} style={styles.row}>
            {ROWS.map((c) => {
              const cell = r * 5 + c;
              if (HOLES.includes(cell)) return <View key={c} style={styles.hole} />;
              const mark = marks[cell]!;
              const word = { correct: 'right place', present: 'wrong place', absent: 'not in this word' }[mark];
              return (
                <Pressable
                  key={c}
                  accessibilityRole="button"
                  accessibilityLabel={`${cells[cell]}, row ${r + 1}, column ${c + 1}, ${word}`}
                  accessibilityState={{ selected: picked === cell, disabled: !playing || mark === 'correct' }}
                  disabled={!playing || state.cells[cell] === weave(puzzle.words)![cell]}
                  onPress={() => tap(cell)}
                  style={[
                    styles.tile,
                    mark === 'correct' && { backgroundColor: colors.correct, borderColor: colors.correct },
                    mark === 'present' && { backgroundColor: colors.present, borderColor: colors.present },
                    picked === cell && styles.picked,
                  ]}
                >
                  <Text style={[styles.letter, mark !== 'absent' && { color: colors.white }]}>{cells[cell]}</Text>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
      <Message>{message}</Message>
      <HintList hints={hints} />
      {playing ? (
        <HintRow
          label={state.hintsUsed < MAX_LETTER_HINTS ? `Reveal a letter (-${LETTER_PENALTY})` : 'No more hints'}
          disabled={state.hintsUsed >= MAX_LETTER_HINTS}
          onHint={takeHint}
          onQuit={onQuit}
        />
      ) : (
        <>
          <Body muted>{puzzle.words.join(' · ')}</Body>
          <ResultCard title={state.status === 'won' ? `Solved with ${left} ${left === 1 ? 'swap' : 'swaps'} left!` : 'Out of swaps'} score={score} fact={puzzle.fact} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { gap: 6, alignItems: 'center' },
  row: { flexDirection: 'row', gap: 6 },
  hole: { width: 56, height: 56 },
  tile: {
    width: 56,
    height: 56,
    borderWidth: 2,
    borderColor: colors.border,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
  },
  picked: { borderColor: colors.navy, borderWidth: 4, transform: [{ scale: 1.08 }] },
  letter: { fontSize: 26, fontWeight: '800', color: colors.text },
});
