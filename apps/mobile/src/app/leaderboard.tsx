import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { REGIONS, countriesInScope, scopeKey, scopeLabel, scopesForCountry, type CountryCode } from '@bizquest/game-engine';

import { Body, Card, Chip, Screen } from '../components/ui';
import { colors, space } from '../config/theme';
import { backend, type LeaderboardEntry } from '../services';
import { useUser } from '../state/session';

/** Rankings for the player's country, continent, business region or the whole world. */
export default function LeaderboardScreen() {
  const user = useUser();
  const scopes = useMemo(() => scopesForCountry(user.region as CountryCode), [user.region]);
  const [index, setIndex] = useState(0);
  const [rows, setRows] = useState<LeaderboardEntry[]>([]);
  const scope = scopes[index]!;

  useFocusEffect(
    useCallback(() => {
      backend
        .leaderboard({ countries: scope.kind === 'world' ? null : countriesInScope(scope) })
        .then(setRows)
        .catch(() => setRows([]));
    }, [scope]),
  );

  return (
    <Screen>
      <View style={styles.tabs}>
        {scopes.map((s, i) => (
          <Chip key={scopeKey(s)} label={scopeLabel(s)} selected={i === index} onPress={() => setIndex(i)} />
        ))}
      </View>
      <Card>
        {rows.map((r, i) => {
          const me = r.userId === user.id;
          const flag = REGIONS.find((x) => x.code === r.region)?.flag;
          return (
            <View key={r.userId} style={[styles.row, me && styles.me]}>
              <Text style={styles.rank}>{i + 1}</Text>
              <Text style={styles.name}>
                {flag} {r.username}
                {r.isSample ? <Text style={styles.sample}> sample</Text> : null}
              </Text>
              <Text style={styles.points}>{r.points}</Text>
            </View>
          );
        })}
        {rows.length === 0 ? <Body muted>No scores yet.</Body> : null}
      </Card>
      <Body muted>Players are ranked by their home country. Weekly and monthly boards come with the cloud version.</Body>
    </Screen>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: space(2), paddingHorizontal: space(2), borderRadius: 8 },
  me: { backgroundColor: '#FFF6D6' },
  rank: { width: 28, fontWeight: '800', color: colors.muted },
  name: { flex: 1, fontSize: 16, color: colors.text, fontWeight: '600' },
  sample: { fontSize: 11, color: colors.muted, fontWeight: '400' },
  points: { fontWeight: '800', fontSize: 16, color: colors.text },
});
