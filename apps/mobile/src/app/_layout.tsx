import { Stack } from 'expo-router/stack';
import { StatusBar } from 'expo-status-bar';

import { Loading } from '../components/ui';
import { colors } from '../config/theme';
import { ContentProvider } from '../state/content';
import { PrefsProvider } from '../state/prefs';
import { SessionProvider, useSession } from '../state/session';

function RootNavigator() {
  const { user, loading } = useSession();
  if (loading) return <Loading />;
  const signedIn = !!user;
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.navy },
        headerTintColor: colors.white,
        headerTitleStyle: { fontWeight: '700' },
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="index" options={{ title: 'BizQuest' }} />
        <Stack.Screen name="play/bizword" options={{ title: 'BizWord' }} />
        <Stack.Screen name="play/practice" options={{ title: 'Choose your game' }} />
        <Stack.Screen name="region" options={{ title: 'Region of interest' }} />
        <Stack.Screen name="duel" options={{ title: 'Duel' }} />
        <Stack.Screen name="duel-online" options={{ title: 'Online duel' }} />
        <Stack.Screen name="leaderboard" options={{ title: 'Leaderboard' }} />
        <Stack.Screen name="profile" options={{ title: 'Profile' }} />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="login" options={{ headerShown: false }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SessionProvider>
      <StatusBar style="light" />
      <PrefsProvider>
        <ContentProvider>
          <RootNavigator />
        </ContentProvider>
      </PrefsProvider>
    </SessionProvider>
  );
}
