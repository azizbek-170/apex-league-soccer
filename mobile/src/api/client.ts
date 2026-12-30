// Yagona API klient. Release APK'da manzil faqat EXPO_PUBLIC_API_URL dan olinadi.
// Expo Go'da (dev) backend Metro bilan bitta kompyuterda ishlaydi, shuning uchun
// kompyuter IP'si o'zgarsa ham ulanish uzilmasligi uchun Metro IP'si ishlatiladi.
import Constants from 'expo-constants';

import { getDeviceId } from '@/lib/device';

import type {
  ApPath,
  Cup,
  League,
  LeagueOption,
  LegendRotation,
  Lineup,
  Market,
  MatchMode,
  MatchReward,
  Opponent,
  OwnedPlayer,
  PackTier,
  PhotoCredit,
  Packs,
  Player,
  Profile,
  ScoutGroup,
  TransferPlayer,
} from './types';

const LAN_API = /^http:\/\/\d+(?:\.\d+){3}:(\d+)$/;

function resolveApiUrl(): string {
  const fromEnv = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/+$/, '');
  if (!__DEV__) return fromEnv;
  // Faqat uy tarmog'idagi (http://IP:port) manzil almashtiriladi; domen o'zgarmaydi.
  const port = fromEnv ? LAN_API.exec(fromEnv)?.[1] : '8010';
  const host = Constants.expoConfig?.hostUri?.split(':')[0] ?? globalThis.location?.hostname; // web'da hostUri yo'q
  return port && host && /^\d+(\.\d+){3}$/.test(host) ? `http://${host}:${port}` : fromEnv;
}

export const API_URL = resolveApiUrl();

/** Rasm manzili: nisbiy yo'l bo'lsa API serverdan olinadi. */
export function photoSource(url: string | null | undefined): string | null {
  if (!url) return null;
  return /^https?:\/\//.test(url) ? url : API_URL ? `${API_URL}${url}` : null;
}

export class ApiError extends Error {
  constructor(
    public code: string,
    public status: number,
  ) {
    super(code);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!API_URL) throw new ApiError('config', 0);
  const deviceId = await getDeviceId();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Device-Id': deviceId,
        ...(init.headers ?? {}),
      },
    });
  } catch {
    throw new ApiError('network', 0);
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    let code = `http_${res.status}`;
    try {
      const body = await res.json();
      if (typeof body?.detail === 'string') code = body.detail;
    } catch {}
    throw new ApiError(code, res.status);
  }
  return (await res.json()) as T;
}

const post = <T>(path: string, body?: unknown) =>
  request<T>(path, { method: 'POST', body: body ? JSON.stringify(body) : undefined });

export const api = {
  health: () => request<{ status: string; players: number }>('/health'),
  me: () => request<Profile>('/me'),
  renameTeam: (team_name: string) =>
    request<Profile>('/me', { method: 'PATCH', body: JSON.stringify({ team_name }) }),
  player: (id: number, level = 0) => request<Player>(`/players/${id}?level=${level}`),
  legends: () => request<LegendRotation>('/legends/current'),
  squad: () => request<OwnedPlayer[]>('/squad'),
  lineup: () => request<Lineup>('/squad/lineup'),
  saveLineup: (formation: string, slots: (number | null)[]) =>
    request<Lineup>('/squad/lineup', { method: 'PUT', body: JSON.stringify({ formation, slots }) }),
  sign: (player_id: number) => post<OwnedPlayer>('/squad/sign', { player_id }),
  upgrade: (owned_id: number, currency: 'dollars' | 'diamonds' = 'dollars') =>
    post<OwnedPlayer>(`/squad/${owned_id}/upgrade?currency=${currency}`),
  release: (owned_id: number) => request<Profile>(`/squad/${owned_id}`, { method: 'DELETE' }),
  matchLineup: () => request<OwnedPlayer[]>('/matches/lineup'),
  opponent: (mode: MatchMode) => request<Opponent>(`/matches/opponent?mode=${mode === 'training' ? 'quick' : mode}&seed=${Date.now() % 100000}`),
  /** match_key: bitta o'yin uchun bitta kalit, qayta yuborilsa ham natija bir marta yoziladi. */
  submitMatch: (goals_for: number, goals_against: number, mode: MatchMode, match_key: string, pens?: [number, number]) =>
    post<MatchReward>('/matches', { goals_for, goals_against, mode, match_key, pens }),
  cup: () => request<Cup>('/cup'),
  newCup: () => post<Cup>('/cup/new'),
  transfers: (q: string, group?: ScoutGroup) =>
    request<TransferPlayer[]>(`/transfers?q=${encodeURIComponent(q)}${group ? `&group=${group}` : ''}`),
  buyDirect: (player_id: number) => post<OwnedPlayer>(`/transfers/${player_id}`),
  backupCode: () => post<{ code: string }>('/me/backup-code'),
  restore: (code: string) => post<Profile>('/me/restore', { code }),
  league: () => request<League>('/league'),
  newSeason: () => post<League>('/league/new-season'),
  leagues: () => request<LeagueOption[]>('/leagues'),
  selectLeague: (league_id: string) => post<League>('/league/select', { league_id }),
  photoCredits: () => request<PhotoCredit[]>('/photos-credits'),
  ap: () => request<ApPath>('/ap'),
  claimAp: (tier: number) => post<ApPath>(`/ap/claim/${tier}`),
  market: () => request<Market>('/market'),
  buy: (player_id: number) => post<OwnedPlayer>(`/market/buy/${player_id}`),
  packs: () => request<Packs>('/packs'),
  scout: (tier: PackTier, group?: ScoutGroup) =>
    post<OwnedPlayer>(`/scouts/${tier}${group ? `?group=${group}` : ''}`),
  agent: (tier: PackTier) => post<OwnedPlayer>(`/agents/${tier}`),
};
