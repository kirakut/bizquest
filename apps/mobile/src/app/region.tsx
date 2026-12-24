import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { allScopes, countMatching, sameScope, scopeKey, scopeLabel, type Scope } from '@bizquest/game-engine';

import { Body, Card, Screen } from '../components/ui';
import { colors, radius, space } from '../config/theme';
import { usePuzzles } from '../state/content';
import { usePrefs } from '../state/prefs';

/** Pick where puzzles come from: a country, a continent, a business region or the whole world. */
export default function RegionScreen() {
  const { scope, setScope } = usePrefs();
  const puzzles = usePuzzles();
  const logos = usePuzzles('logos');

  function pick(s: Scope) {
    setScope(s);
    router.back();
  }

  return (
    <Screen>
      <Body muted>
        Choose where your puzzles come from. Wider regions mix in companies and terms from more countries. Global business
        words are included unless you choose “Only” your region when you set up a game.
      </Body>
      {allScopes().map((group) => (
        <Card key={group.title}>
          <Text style={styles.group}>{group.title}</Text>
          {group.scopes.map((s) => {
            const selected = sameScope(s, scope);
            return (
              <Pressable
                key={scopeKey(s)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => pick(s)}
                style={({ pressed }) => [styles.row, selected && styles.selected, pressed && { opacity: 0.8 }]}
              >
                <Text style={[styles.name, selected && { color: colors.white }]}>{scopeLabel(s)}</Text>
                <Text style={[styles.count, selected && { color: colors.gold }]}>{countMatching(puzzles, s, {})} puzzles · {countMatching(logos, s, { localOnly: true })} {s.kind === 'world' ? 'logos' : 'local logos'}</Text>
              </Pressable>
            );
          })}
        </Card>
      ))}
      <View style={{ height: space(4) }} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { fontSize: 13, fontWeight: '800', letterSpacing: 1, color: colors.muted, textTransform: 'uppercase' },
  row: {
    gap: space(1),
    paddingVertical: space(3),
    paddingHorizontal: space(3),
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  selected: { backgroundColor: colors.navy, borderColor: colors.navy },
  name: { fontSize: 16, fontWeight: '600', color: colors.text },
  count: { fontSize: 13, color: colors.muted },
});
