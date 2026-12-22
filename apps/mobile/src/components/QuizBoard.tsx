import { StyleSheet, Text, View } from 'react-native';
import { FIFTY_FIFTY_PENALTY, fiftyFifty, quiz, shuffled, type QuizPuzzle } from '@bizquest/game-engine';

import { colors, space } from '../config/theme';
import { HintRow, OptionButton, PuzzleMeta, ResultCard, useRound, type BoardProps, type OptionMark } from './boardKit';
import { Card } from './ui';

export function QuizBoard({ puzzle, onFinished, onQuit }: BoardProps<QuizPuzzle>) {
  const { state, playing, move, takeHint, score } = useRound(quiz, puzzle, onFinished);
  const out = state.hintsUsed ? fiftyFifty(puzzle) : [];

  function mark(option: string): OptionMark | undefined {
    if (!playing && option === puzzle.answer) return 'right';
    if (option === state.chosen) return 'wrong';
    return out.includes(option) ? 'out' : undefined;
  }

  return (
    <View style={{ gap: space(3) }}>
      <PuzzleMeta puzzle={puzzle} />
      <Card>
        <Text accessibilityRole="header" style={styles.question}>{puzzle.question}</Text>
      </Card>
      {shuffled(puzzle).map((o) => (
        <OptionButton key={o} label={o} mark={mark(o)} disabled={!playing || out.includes(o)} onPress={() => move({ type: 'answer', option: o })} />
      ))}
      {playing ? (
        <HintRow label={out.length ? '50:50 used' : `50:50 (-${FIFTY_FIFTY_PENALTY})`} disabled={out.length > 0} onHint={takeHint} onQuit={onQuit} />
      ) : (
        <ResultCard title={state.status === 'won' ? 'Correct!' : 'Not this time'} score={score} fact={puzzle.fact} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  question: { fontSize: 20, lineHeight: 27, fontWeight: '800', color: colors.text },
});
