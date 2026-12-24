import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import {
  CATEGORIES,
  SECTORS,
  countMatching,
  scopeLabel,
  type Difficulty,
  type GameType,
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

export function GamePicker({ value, onChange }: { value: GameType; onChange: (id: GameType) => void }) {
  return (
    <View style={styles.wrap}>
      {GAME_CATALOG.map((g) => (
        <Chip
          key={g.id}
          label={`${g.emoji} ${g.name}`}
          selected={value === g.id}
          onPress={() => onChange(g.id)}
        />
      ))}
    </View>
  );
}

/** Topic (category), sector, word length (BizWord only) and difficulty chips, with how many puzzles match. */
export function PuzzleFilters({ game, scope, filter, onChange }: { game: GameType; scope: Scope; filter: PuzzleFilter; onChange: (f: PuzzleFilter) => void }) {
  const puzzles = usePuzzles(game);
  const count = countMatching(puzzles, scope, filter);
  // Only offer sectors that have puzzles for the chosen topic and region.
  const sectors = SECTORS.filter((sec) => countMatching(puzzles, scope, { category: filter.category, sector: sec, localOnly: filter.localOnly }) > 0);
  const place = scopeLabel(scope);
  return (
    <View style={{ gap: space(3) }}>
      {scope.kind !== 'world' ? (
        <View style={{ gap: space(2) }}>
          <Text style={styles.heading}>{game === 'logos' ? 'Whose brands' : 'Where from'}</Text>
          <View style={styles.wrap}>
            <Chip label={`${place} + world-famous`} selected={!filter.localOnly} onPress={() => onChange({ ...filter, localOnly: undefined })} />
            <Chip label={`Only ${place}`} selected={!!filter.localOnly} onPress={() => onChange({ ...filter, localOnly: true, sector: undefined })} />
          </View>
        </View>
      ) : null}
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
      {game === 'bizword' ? (
        <View style={{ gap: space(2) }}>
          <Text style={styles.heading}>Number of letters</Text>
          <View style={styles.wrap}>
            <Chip label="Any" selected={filter.length === undefined} onPress={() => onChange({ ...filter, length: undefined })} />
            {WORD_LENGTHS.map((n) => (
              <Chip key={n} label={String(n)} selected={filter.length === n} onPress={() => onChange({ ...filter, length: n })} />
            ))}
          </View>
        </View>
      ) : null}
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
