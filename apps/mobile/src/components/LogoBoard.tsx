import { Linking, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { CLUE_PENALTY, LOGO_TRIES, cluesShown, logoGuess, shuffled, type LogoArt, type LogoPuzzle } from '@bizquest/game-engine';

import { colors, radius, space } from '../config/theme';
import { HintRow, OptionButton, PuzzleMeta, ResultCard, useRound, type BoardProps, type OptionMark } from './boardKit';
import { Body, Card } from './ui';

const LOGO_SIZE = 168;
/** Where a company can ask for its logo to be removed. Swap for a support address before launch. */
const LOGO_CONTACT = 'https://github.com/kirakut/bizquest/issues';

/** Yellow and other pale logos disappear on white, so they get a dark background. */
function isPale(hex: string): boolean {
  const n = parseInt(hex.slice(1), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 180;
}

function Logo({ art }: { art: LogoArt }) {
  return (
    <View accessible accessibilityRole="image" accessibilityLabel="The company's logo" style={[styles.logo, isPale(art.color) && { backgroundColor: colors.navy }]}>
      <Svg width={LOGO_SIZE} height={LOGO_SIZE} viewBox={`0 0 ${art.size} ${art.size}`}>
        <Path
          d={art.d}
          fill={art.line ? 'none' : art.color}
          stroke={art.line ? art.color : 'none'}
          strokeWidth={art.size / 30}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
}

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
        {puzzle.logo ? (
          <View>
            <Logo art={puzzle.logo} />
            <Text style={styles.notice}>
              Logos are trademarks of their owners, shown only to identify the company in this quiz. BizQuest isn&apos;t affiliated with or endorsed by them. Please don&apos;t copy or reuse them. Is it your logo and you&apos;d like it removed?{' '}
              <Text accessibilityRole="link" style={styles.link} onPress={() => Linking.openURL(LOGO_CONTACT).catch(() => undefined)}>Contact us</Text> and we&apos;ll delete the puzzle.
            </Text>
          </View>
        ) : (
          <View style={styles.swatches} accessibilityLabel="The brand's colours">
            {puzzle.colors.map((c) => (
              <View key={c} style={[styles.swatch, { backgroundColor: c }]} />
            ))}
          </View>
        )}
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
  logo: { alignItems: 'center', paddingVertical: space(5), borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, marginVertical: space(2) },
  notice: { fontSize: 11, lineHeight: 15, color: colors.muted, marginBottom: space(2) },
  link: { color: colors.navy, fontWeight: '700', textDecorationLine: 'underline' },
  swatches: { flexDirection: 'row', height: 72, borderRadius: radius.md, overflow: 'hidden', borderWidth: 1, borderColor: colors.border, marginVertical: space(2) },
  swatch: { flex: 1 },
  clue: { flexDirection: 'row', gap: space(2), alignItems: 'baseline' },
  clueNumber: { fontSize: 15, fontWeight: '800', color: colors.muted, width: 16 },
});
