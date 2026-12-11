import { api, ApiError } from '@/api/client';
import type { TKey } from '@/i18n/translations';

import { useAsync } from './useAsync';

export const useProfile = () => useAsync(() => api.me());
export const useSquad = () => useAsync(() => api.squad());
export const useLegends = () => useAsync(() => api.legends(), [], false);
export const usePlayers = (position?: string, q?: string, sort?: string) =>
  useAsync(() => api.players({ position, q, sort }), [position, q, sort], false);
export const useLineup = () => useAsync(() => api.lineup());
export const useLeague = () => useAsync(() => api.league());
export const useAp = () => useAsync(() => api.ap());
export const useMarket = () => useAsync(() => api.market());
export const usePacks = () => useAsync(() => api.packs(), [], false);

/** Backend xato kodini tarjima kalitiga aylantiradi. */
export function errorKey(e: unknown): TKey {
  const code = e instanceof ApiError ? e.code : 'unknown';
  switch (code) {
    case 'not_enough_dollars':
      return 'notEnoughCoins';
    case 'not_enough_diamonds':
      return 'notEnoughGems';
    case 'not_in_market':
      return 'notInMarket';
    case 'no_players_left':
      return 'noPlayersLeft';
    case 'invalid_lineup':
      return 'invalidLineup';
    case 'already_owned':
      return 'alreadyOwned';
    case 'legend_not_available':
      return 'legendNotAvailable';
    case 'already_maxed':
      return 'alreadyMaxed';
    case 'squad_too_small':
      return 'squadTooSmall';
    case 'network':
      return 'networkError';
    case 'config':
      return 'configError';
    default:
      return 'errorTitle';
  }
}
