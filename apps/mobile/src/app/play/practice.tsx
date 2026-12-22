import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';

import { GamePicker, PuzzleFilters, ScopeRow } from '../../components/Pickers';
import { Body, Button, Card, Screen, Title } from '../../components/ui';
import { catalogEntry } from '../../games/catalog';
import { useGuest } from '../../state/guest';
import { usePrefs } from '../../state/prefs';
import { useSession } from '../../state/session';

/** Choose game, category, region, sector, difficulty and number of letters, then play. */
export default function PracticeSetupScreen() {
  const { user } = useSession();
  const { scope, filter, setFilter } = usePrefs();
  const { game: gameParam } = useLocalSearchParams<{ game?: string }>();
  const [game, setGame] = useState(catalogEntry(gameParam).id);
  const guest = useGuest();
  return (
    <Screen>
      <Card>
        <Title>Game</Title>
        <GamePicker value={game} onChange={setGame} />
        <Body muted>{catalogEntry(game).blurb}.</Body>
      </Card>
      <ScopeRow scope={scope} />
      <Card>
        <Title>Your puzzle</Title>
        <PuzzleFilters game={game} scope={scope} filter={filter} onChange={setFilter} />
      </Card>
      {!user && guest ? <Body muted>{guest.gamesLeft} free {guest.gamesLeft === 1 ? 'game' : 'games'} left. Five quiz questions count as one game.</Body> : null}
      <Button label="Start" onPress={() => router.push({ pathname: '/play/[game]', params: { game, mode: 'practice' } })} />
    </Screen>
  );
}
