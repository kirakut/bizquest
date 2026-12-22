import { StyleSheet, Text, View } from 'react-native';
import { CLUE_PENALTY, LOGO_TRIES, cluesShown, logoGuess, shuffled, type LogoPuzzle } from '@bizquest/game-engine';

import { colors, radius, space } from '../config/theme';
import { HintRow, OptionButton, PuzzleMeta, ResultCard, useRound, type BoardProps, type OptionMark } from './boardKit';
import { Body, Card } from './ui';

export function LogoBoard({ puzzle, onFinished, onQuit }: BoardProps<LogoPuzzle>) {
  const { state, playing, move, takeHint, score } = useRound(logoGuess, puzzle, onFinished);
  const shown = playing ? cluesShown(state) : 3;
  const left = LOGO_TRIES - state.picks.length;

  function mark(option: string): OptionMark | undefined {
    if (!playing && option === puzzle.answer) return 'right';
    return state.picks.includes(option) ? 'wrong' : undefined;
  }

  return (
    <View style={{ gap: space(3) }}>
      <PuzzleMeta puzzle={puzzle} first={playing ? `${left} ${left === 1 ? 'try' : 'tries'} left` : undefined} />
      <Card>
        <Text accessibilityRole="header" style={styles.ask}>Whose logo is this?</Text>
        <View style={styles.swatches} accessibilityLabel="The brand's colours">
          {puzzle.colors.map((c) => (
            <View key={c} style={[styles.swatch, { backgroundColor: c }]} />
          ))}
        </View>
        {puzzle.clues.slice(0, shown).map((c, i) => (
          <View key={c} style={styles.clue}>
            <Text style={styles.clueNumber}>{i + 1}</Text>
            <View style={{ flex: 1 }}>
              <Body>{c}</Body>
            </View>
          </View>
        ))}
      </Card>
      {shuffled(puzzle).map((o) => (
        <OptionButton key={o} label={o} mark={mark(o)} disabled={!playing || state.picks.includes(o)} onPress={() => move({ type: 'pick', option: o })} />
      ))}
      {playing ? (
        <HintRow label={shown < 3 ? `Next clue (-${CLUE_PENALTY})` : 'No more clues'} disabled={shown >= 3} onHint={takeHint} onQuit={onQuit} />
      ) : (
        <ResultCard title={state.status === 'won' ? `Yes, ${puzzle.answer}!` : `It was ${puzzle.answer}`} score={score} fact={puzzle.fact} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  ask: { fontSize: 20, fontWeight: '800', color: colors.text },
  swatches: { flexDirection: 'row', height: 72, borderRadius: radius.md, overflow: 'hidden', borderWidth: 1, borderColor: colors.border, marginVertical: space(2) },
  swatch: { flex: 1 },
  clue: { flexDirection: 'row', gap: space(2), alignItems: 'baseline' },
  clueNumber: { fontSize: 15, fontWeight: '800', color: colors.muted, width: 16 },
});
