import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { REGIONS } from '@bizquest/game-engine';

import { Body, Card, Chip, Screen } from '../components/ui';
import { colors, space } from '../config/theme';
import { backend, type LeaderboardEntry } from '../services';
import { useUser } from '../state/session';

export default function LeaderboardScreen() {
  const user = useUser();
  const [global, setGlobal] = useState(false);
  const [rows, setRows] = useState<LeaderboardEntry[]>([]);
  const region = REGIONS.find((r) => r.code === user.region);

  useFocusEffect(
    useCallback(() => {
      backend
        .leaderboard(global ? { kind: 'global' } : { kind: 'region', region: user.region })
        .then(setRows)
        .catch(() => setRows([]));
    }, [global, user.region]),
  );

  return (
    <Screen>
      <View style={styles.tabs}>
        <Chip label={`${region?.flag} ${region?.name}`} selected={!global} onPress={() => setGlobal(false)} />
        <Chip label={'\u{1F30F} Global'} selected={global} onPress={() => setGlobal(true)} />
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
      <Body muted>Points from all games. Weekly and monthly boards come with the cloud version.</Body>
    </Screen>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', gap: space(2) },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: space(2), paddingHorizontal: space(2), borderRadius: 8 },
  me: { backgroundColor: '#FFF6D6' },
  rank: { width: 28, fontWeight: '800', color: colors.muted },
  name: { flex: 1, fontSize: 16, color: colors.text, fontWeight: '600' },
  sample: { fontSize: 11, color: colors.muted, fontWeight: '400' },
  points: { fontWeight: '800', fontSize: 16, color: colors.text },
});
