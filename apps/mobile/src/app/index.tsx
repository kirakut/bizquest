import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { REGIONS, dayKey, scopeLabel } from '@bizquest/game-engine';

import { ScopeRow } from '../components/Pickers';
import { Body, Button, Card, Title, Screen } from '../components/ui';
import { env } from '../config/env';
import { colors, radius, space } from '../config/theme';
import { GAME_CATALOG } from '../games/catalog';
import { backend, type GameResult, type PlayerStats } from '../services';
import { usePrefs } from '../state/prefs';
import { useUser } from '../state/session';

export default function HomeScreen() {
  const user = useUser();
  const [stats, setStats] = useState<PlayerStats | null>(null);
  const [daily, setDaily] = useState<GameResult | null>(null);
  const region = REGIONS.find((r) => r.code === user.region);
  const { scope } = usePrefs();

  useFocusEffect(
    useCallback(() => {
      backend.stats().then(setStats).catch(() => undefined);
      backend.dailyResult(dayKey(new Date(), user.region), 'bizword').then(setDaily).catch(() => undefined);
    }, [user.region]),
  );

  return (
    <Screen>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.hello}>Hi {user.username}</Text>
          <Text style={styles.sub}>
            Home country: {region?.flag} {region?.name}
          </Text>
        </View>
        <Pressable onPress={() => router.push('/profile')} accessibilityRole="button" style={styles.avatar}>
          <Text style={styles.avatarText}>{user.username.slice(0, 1).toUpperCase()}</Text>
        </Pressable>
      </View>

      <View style={styles.stats}>
        <Stat label="Points" value={stats?.totalPoints ?? 0} />
        <Stat label="Streak" value={stats?.currentStreak ?? 0} />
        <Stat label="Played" value={stats?.played ?? 0} />
        <Stat label="Won" value={stats?.won ?? 0} />
      </View>

      <Card style={{ backgroundColor: colors.navy, borderColor: colors.navy }}>
        <ScopeRow scope={scope} light />
        <Text style={[styles.dailyLabel, { marginTop: space(2) }]}>TODAY&apos;S BIZWORD</Text>
        {daily ? (
          <Text style={styles.dailyText}>
            {daily.won ? `Solved in ${daily.guesses} for ${daily.points} points.` : 'Not solved today.'} New puzzle tomorrow.
          </Text>
        ) : (
          <Text style={styles.dailyText}>Everyone who picked {scopeLabel(scope).replace(/^\S+\s/, '')} gets the same puzzle today.</Text>
        )}
        <Button
          kind="secondary"
          label={daily ? 'See today\u2019s result' : 'Play today\u2019s puzzle'}
          onPress={() => router.push({ pathname: '/play/bizword', params: { mode: 'daily' } })}
        />
      </Card>

      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Button kind="ghost" label="Choose & play" onPress={() => router.push('/play/practice')} />
        </View>
        <View style={{ flex: 1 }}>
          <Button kind="ghost" label="Duel a friend" onPress={() => router.push('/duel')} />
        </View>
      </View>
      <Button kind="ghost" label="Leaderboard" onPress={() => router.push('/leaderboard')} />

      <Title>Games</Title>
      {GAME_CATALOG.map((g) => (
        <Card key={g.id} style={!g.available ? { opacity: 0.55 } : undefined}>
          <View style={styles.row}>
            <Text style={{ fontSize: 28 }}>{g.emoji}</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.gameName}>{g.name}</Text>
              <Body muted>{g.blurb}</Body>
            </View>
            <Text style={g.available ? styles.badgeLive : styles.badgeSoon}>{g.available ? 'Live' : 'Soon'}</Text>
          </View>
        </Card>
      ))}

      <Text style={styles.envNote}>
        {env.appEnv.toUpperCase()} · {backend.name}
      </Text>
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center' },
  hello: { fontSize: 24, fontWeight: '800', color: colors.text },
  sub: { fontSize: 14, color: colors.muted },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 20, fontWeight: '800', color: colors.navy },
  stats: { flexDirection: 'row', gap: space(2) },
  stat: {
    flex: 1,
    backgroundColor: colors.white,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    paddingVertical: space(3),
  },
  statValue: { fontSize: 20, fontWeight: '800', color: colors.text },
  statLabel: { fontSize: 12, color: colors.muted },
  dailyLabel: { color: colors.gold, fontWeight: '800', letterSpacing: 1, fontSize: 12 },
  dailyText: { color: colors.white, fontSize: 16, marginBottom: space(2) },
  row: { flexDirection: 'row', gap: space(3), alignItems: 'center' },
  gameName: { fontSize: 16, fontWeight: '700', color: colors.text },
  badgeLive: { color: colors.correct, fontWeight: '800', fontSize: 12 },
  badgeSoon: { color: colors.muted, fontWeight: '800', fontSize: 12 },
  envNote: { textAlign: 'center', color: colors.muted, fontSize: 11, marginTop: space(4) },
});
