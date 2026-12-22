import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { GUEST_GAMES, guestStatus, type GuestStatus } from '../services/guest';

/** The guest's status, read again each time the screen is shown or `version` changes. Null while loading. */
export function useGuest(version = 0): GuestStatus | null {
  const [status, setStatus] = useState<GuestStatus | null>(null);
  useFocusEffect(
    useCallback(() => {
      guestStatus().then(setStatus).catch(() => setStatus({ gamesLeft: GUEST_GAMES, points: 0, playedIds: new Set() }));
      // eslint-disable-next-line react-hooks/exhaustive-deps -- version only forces a re-read
    }, [version]),
  );
  return status;
}
