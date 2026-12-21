import { useState } from 'react';
import { router } from 'expo-router';

import { GamePicker, PuzzleFilters, ScopeRow } from '../../components/Pickers';
import { Button, Card, ErrorText, Screen, Title } from '../../components/ui';
import { usePrefs } from '../../state/prefs';

/** Choose game, category, region, sector, difficulty and number of letters, then play. */
export default function PracticeSetupScreen() {
  const { scope, filter, setFilter } = usePrefs();
  const [game, setGame] = useState('bizword');
  const [note, setNote] = useState<string | null>(null);
  return (
    <Screen>
      <Card>
        <Title>Game</Title>
        <GamePicker value={game} onChange={setGame} onUnavailable={(name) => setNote(`${name} is coming soon`)} />
        <ErrorText>{note}</ErrorText>
      </Card>
      <ScopeRow scope={scope} />
      <Card>
        <Title>Your puzzle</Title>
        <PuzzleFilters scope={scope} filter={filter} onChange={setFilter} />
      </Card>
      <Button label="Start" onPress={() => router.push({ pathname: '/play/bizword', params: { mode: 'practice' } })} />
    </Screen>
  );
}
