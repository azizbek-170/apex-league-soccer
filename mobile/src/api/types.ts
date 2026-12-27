import type { StatKey } from '@/shared/rules';
import type { CardStyle } from '@/theme/colors';

export { STAT_KEYS } from '@/shared/rules';
export type { StatKey };

export type Player = {
  id: number;
  name: string;
  position: string;
  nation: string;
  club: string;
  source_rating: number;
  base_rating: number;
  rating: number;
  level: number;
  max_level: number;
  is_maxed: boolean;
  star: boolean;
  card: CardStyle;
  stats: Record<StatKey, number>;
  is_legend: boolean;
  fame: 'icon' | 'average' | null;
  price: number;
  /** Litsenziyali rasm (API'ga nisbiy yoki https). null bo'lsa sprite ko'rsatiladi. */
  photo_url: string | null;
};

export type OwnedPlayer = Player & { owned_id: number; upgrade_cost: number; upgrade_cost_diamonds: number; refund: number };

export type Profile = {
  id: number;
  team_name: string;
  dollars: number;
  diamonds: number;
  ap: number;
  ap_tier: number;
  ap_ends_at: string;
  squad_size: number;
  formation: string;
  dataset: string;
  league_id: string;
};

export type LegendRotation = {
  period: number;
  starts_at: string;
  ends_at: string;
  rotation_days: number;
  legends: Player[];
};

export type Slot = { index: number; pos: string; x: number; y: number; player: OwnedPlayer | null };
export type Lineup = { formation: string; formations: string[]; slots: Slot[]; bench: OwnedPlayer[] };

export type Opponent = { name: string; strength: number; formation: string; players: Player[] };

export type LeagueRow = {
  team: string;
  is_user: boolean;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  points: number;
};
export type Fixture = { round: number; home: string; away: string; hg: number | null; ag: number | null; pens: [number, number] | null };
export type Cup = {
  season: number;
  round: number;
  rounds: number;
  finished: boolean;
  champion: boolean;
  winner: string | null;
  next_opponent: string | null;
  team: string;
  fixtures: Fixture[];
};
export type TransferPlayer = Player & { direct_price: number; owned: boolean };
export type League = {
  league_id: string;
  league_name: string;
  season: number;
  round: number;
  rounds: number;
  finished: boolean;
  next_opponent: string | null;
  table: LeagueRow[];
  fixtures: Fixture[];
};

export type LeagueOption = { id: string; name: string; country: string; teams: string[] };

export type PhotoCredit = { name: string; author: string; license: string; license_url: string; source: string; changes: string };

export type ApTier = {
  tier: number;
  ap: number;
  dollars: number;
  diamonds: number;
  legend: 'icon' | 'average' | null;
  legend_player: Player | null;
  unlocked: boolean;
  claimed: boolean;
};
export type ApPath = { ap: number; period: number; ends_at: string; tiers: ApTier[] };

export type MarketSlot = { slot: number; line: 'ATT' | 'MID' | 'DEF' | 'GK'; sold: boolean; player: Player };
export type Market = { seq: number; slots: MarketSlot[] };

export type PackTier = 'common' | 'rare' | 'legendary';
export type PackOption = { tier: PackTier; price: number; min_rating: number; max_rating: number };
export type Packs = { scouts: PackOption[]; agents: PackOption[] };
export type ScoutGroup = 'attacker' | 'midfielder' | 'defender' | 'goalkeeper';

/** training: mashq, natijasi serverga yuborilmaydi. */
export type MatchMode = 'quick' | 'league' | 'cup' | 'training';
export type MatchReward = {
  outcome: 'win' | 'draw' | 'loss';
  dollars: number;
  diamonds: number;
  ap: number;
  points: number;
  champion: boolean;
  pens: [number, number] | null;
  advanced: boolean | null;
  balance_dollars: number;
  balance_diamonds: number;
};
