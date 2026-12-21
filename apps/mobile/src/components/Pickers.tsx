import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import {
  CATEGORIES,
  SECTORS,
  countMatching,
  scopeLabel,
  type Difficulty,
  type PuzzleFilter,
  type Scope,
} from '@bizquest/game-engine';

import { DIFFICULTY_LABEL, WORD_LENGTHS } from '../config/labels';
import { colors, radius, space } from '../config/theme';
import { GAME_CATALOG } from '../games/catalog';
import { usePuzzles } from '../state/content';
import { Body, Chip } from './ui';

/** "Puzzles from: Australia  Change" row. Opens the region of interest picker. */
export function ScopeRow({ scope, light }: { scope: Scope; light?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Change region of interest"
      onPress={() => router.push('/region')}
      style={({ pressed }) => [styles.scopeRow, light && styles.scopeRowLight, pressed && { opacity: 0.8 }]}
    >
      <View style={{ flex: 1 }}>
        <Text style={[styles.scopeLabel, light && { color: colors.gold }]}>REGION OF INTEREST</Text>
        <Text style={[styles.scopeValue, light && { color: colors.white }]}>{scopeLabel(scope)}</Text>
      </View>
      <Text style={[styles.change, light && { color: colors.gold }]}>Change</Text>
    </Pressable>
  );
}

/** Game type chips. Games not built yet show as "soon" and can't be picked. */
export function GamePicker({ value, onChange, onUnavailable }: { value: string; onChange: (id: string) => void; onUnavailable?: (name: string) => void }) {
  return (
    <View style={styles.wrap}>
      {GAME_CATALOG.map((g) => (
        <Chip
          key={g.id}
          label={g.available ? `${g.emoji} ${g.name}` : `${g.name} (soon)`}
          selected={value === g.id}
          onPress={() => (g.available ? onChange(g.id) : onUnavailable?.(g.name))}
        />
      ))}
    </View>
  );
}

/** Topic (category), sector, word length and difficulty chips, with how many puzzles match. */
export function PuzzleFilters({ scope, filter, onChange }: { scope: Scope; filter: PuzzleFilter; onChange: (f: PuzzleFilter) => void }) {
  const puzzles = usePuzzles();
  const count = countMatching(puzzles, scope, filter);
  // Only offer sectors that have puzzles for the chosen topic and region.
  const sectors = SECTORS.filter((sec) => countMatching(puzzles, scope, { category: filter.category, sector: sec }) > 0);
  return (
    <View style={{ gap: space(3) }}>
      <View style={{ gap: space(2) }}>
        <Text style={styles.heading}>Category</Text>
        <View style={styles.wrap}>
          <Chip label="Any" selected={filter.category === undefined} onPress={() => onChange({ ...filter, category: undefined, sector: undefined })} />
          {CATEGORIES.map((c) => (
            <Chip key={c.code} label={c.name} selected={filter.category === c.code} onPress={() => onChange({ ...filter, category: c.code, sector: undefined })} />
          ))}
        </View>
        {filter.category ? <Body muted>{CATEGORIES.find((c) => c.code === filter.category)?.blurb}</Body> : null}
      </View>
      <View style={{ gap: space(2) }}>
        <Text style={styles.heading}>Sector</Text>
        <View style={styles.wrap}>
          <Chip label="Any" selected={filter.sector === undefined} onPress={() => onChange({ ...filter, sector: undefined })} />
          {sectors.map((sec) => (
            <Chip key={sec} label={sec} selected={filter.sector === sec} onPress={() => onChange({ ...filter, sector: sec })} />
          ))}
        </View>
      </View>
      <View style={{ gap: space(2) }}>
        <Text style={styles.heading}>Number of letters</Text>
        <View style={styles.wrap}>
          <Chip label="Any" selected={filter.length === undefined} onPress={() => onChange({ ...filter, length: undefined })} />
          {WORD_LENGTHS.map((n) => (
            <Chip key={n} label={String(n)} selected={filter.length === n} onPress={() => onChange({ ...filter, length: n })} />
          ))}
        </View>
      </View>
      <View style={{ gap: space(2) }}>
        <Text style={styles.heading}>Difficulty</Text>
        <View style={styles.wrap}>
          <Chip label="Any" selected={filter.difficulty === undefined} onPress={() => onChange({ ...filter, difficulty: undefined })} />
          {(Object.keys(DIFFICULTY_LABEL) as Difficulty[]).map((d) => (
            <Chip key={d} label={DIFFICULTY_LABEL[d]} selected={filter.difficulty === d} onPress={() => onChange({ ...filter, difficulty: d })} />
          ))}
        </View>
      </View>
      <Body muted>
        {count > 0
          ? `${count} puzzle${count === 1 ? ' matches' : 's match'}.`
          : 'No exact match yet in this region. You\u2019ll get the closest puzzle, or widen the region.'}
      </Body>
    </View>
  );
}

const styles = StyleSheet.create({
  scopeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: space(3),
  },
  scopeRowLight: { backgroundColor: colors.navySoft, borderColor: colors.navySoft },
  scopeLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 1, color: colors.muted },
  scopeValue: { fontSize: 17, fontWeight: '700', color: colors.text, marginTop: 2 },
  change: { fontSize: 15, fontWeight: '800', color: colors.navy },
  heading: { fontSize: 14, fontWeight: '700', color: colors.text },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
});
