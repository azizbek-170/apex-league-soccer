// ALS'ning o'z rang palitrasi (tungi stadion: to'q ko'k-binafsha fon, neon yashil urg'u)
export const C = {
  bg: '#0B1020',
  bgAlt: '#121a33',
  panel: '#18223f',
  panelHi: '#22305a',
  border: '#2b3a66',
  text: '#F2F5FF',
  textDim: '#9AA6C8',
  accent: '#3DF5A0',
  accentDark: '#0E8F5C',
  gold: '#FFC94A',
  danger: '#FF5A6A',
  home: '#2F7BFF',
  away: '#FF6B3D',
};

export type CardStyle = 'red' | 'olive' | 'bluegreen' | 'black';

// Karta ranglari: gradient ranglari, matn rangi va chegara
export const CARD_THEME: Record<CardStyle, { colors: [string, string, ...string[]]; text: string; border: string }> = {
  red: { colors: ['#8E1B24', '#D2343F', '#7A121A'], text: '#FFF1F1', border: '#FF8A92' },
  olive: { colors: ['#4C5A1E', '#7F8F34', '#3F4A16'], text: '#F7F9E8', border: '#C9D77A' },
  bluegreen: { colors: ['#0A47C9', '#1E9BD8', '#19C98A', '#0B8F67'], text: '#FFFFFF', border: '#7CF7D0' },
  black: { colors: ['#050505', '#1E1E24', '#000000'], text: '#FFD86B', border: '#FFC94A' },
};
