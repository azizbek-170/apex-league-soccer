import { useEffect, useState } from 'react';
import { Image, View, ViewStyle } from 'react-native';

import MANIFEST from '@/assets/sprites/manifest.json';

// tools/sprites/make_sprites.py yaratgan sprite-sheet'lar (sprite-gen recolor bilan ranglangan)
const SHEETS = {
  moves: {
    home: require('@/assets/sprites/player_moves_home.png'),
    away: require('@/assets/sprites/player_moves_away.png'),
    legend: require('@/assets/sprites/player_moves_legend.png'),
  },
  // o'yin ichida: yuqori aniqlik, to'psiz
  match: {
    home: require('@/assets/sprites/player_match_home.png'),
    away: require('@/assets/sprites/player_match_away.png'),
    legend: require('@/assets/sprites/player_match_legend.png'),
  },
  celebrations: {
    home: require('@/assets/sprites/celebrations_home.png'),
    away: require('@/assets/sprites/celebrations_away.png'),
    legend: require('@/assets/sprites/celebrations_legend.png'),
  },
} as const;

export type SheetName = keyof typeof SHEETS;
export type Kit = 'home' | 'away' | 'legend';
export type MoveAnim = 'idle' | 'walk' | 'sprint' | 'dribble' | 'shoot' | 'tackle';
export type CelebrationAnim = 'knee_slide' | 'jump' | 'arms_wide' | 'team' | 'corner_flag' | 'backflip';
export const CELEBRATION_ANIMS: CelebrationAnim[] = ['knee_slide', 'jump', 'arms_wide', 'team', 'corner_flag', 'backflip'];
export const MOVE_ANIMS: MoveAnim[] = ['idle', 'walk', 'sprint', 'dribble', 'shoot', 'tackle'];

type AnimInfo = { row: number; frames: number; fps: number; loop: boolean };

export function animInfo(sheet: SheetName, anim: string): AnimInfo {
  const m = MANIFEST[sheet] as { anims: Record<string, AnimInfo> };
  return m.anims[anim] ?? m.anims[Object.keys(m.anims)[0]];
}

/** Bitta kadrni chizadi (taymersiz) - o'yin maydoni har kadrda shuni ishlatadi. */
export function SpriteFrame({
  sheet,
  kit,
  anim,
  frame,
  size,
  flip,
  style,
}: {
  sheet: SheetName;
  kit: Kit;
  anim: string;
  frame: number;
  size: number;
  flip?: boolean;
  style?: ViewStyle;
}) {
  const m = MANIFEST[sheet];
  const info = animInfo(sheet, anim);
  const rows = Object.keys(m.anims).length;
  const col = ((frame % info.frames) + info.frames) % info.frames;
  return (
    <View style={[{ width: size, height: size, overflow: 'hidden' }, flip && { transform: [{ scaleX: -1 }] }, style]}>
      <Image
        source={SHEETS[sheet][kit]}
        style={{
          width: m.cols * size,
          height: rows * size,
          transform: [{ translateX: -col * size }, { translateY: -info.row * size }],
        }}
        resizeMode="stretch"
        fadeDuration={0}
      />
    </View>
  );
}

/** O'zi harakatlanadigan sprite (kartalar, kuchaytirish va gol nishonlash ekranlari uchun). */
export function PlayerSpriteAnimator({
  sheet = 'moves',
  kit = 'home',
  anim = 'idle',
  size = 96,
  playing = true,
  flip,
  style,
  onEnd,
}: {
  sheet?: SheetName;
  kit?: Kit;
  anim?: string;
  size?: number;
  playing?: boolean;
  flip?: boolean;
  style?: ViewStyle;
  onEnd?: () => void;
}) {
  const info = animInfo(sheet, anim);
  const [state, setState] = useState({ anim, frame: 0 });
  const frame = state.anim === anim ? state.frame : 0;

  const finished = !info.loop && frame >= info.frames - 1;

  useEffect(() => {
    if (!playing || finished) return;
    const id = setInterval(() => {
      setState((s) => {
        const cur = s.anim === anim ? s.frame : 0;
        const next = cur + 1;
        if (next >= info.frames && !info.loop) return { anim, frame: info.frames - 1 };
        return { anim, frame: next % info.frames };
      });
    }, 1000 / info.fps);
    return () => clearInterval(id);
  }, [anim, playing, finished, info.fps, info.frames, info.loop]);

  // Bir martalik animatsiya tugagach, oxirgi kadrni biroz ko'rsatib onEnd chaqiriladi (render paytida emas).
  useEffect(() => {
    if (!finished || !onEnd) return;
    const id = setTimeout(onEnd, 400);
    return () => clearTimeout(id);
  }, [finished, onEnd]);

  return <SpriteFrame sheet={sheet} kit={kit} anim={anim} frame={frame} size={size} flip={flip} style={style} />;
}
