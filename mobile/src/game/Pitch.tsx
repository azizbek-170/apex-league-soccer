'use no memo';
// O'yin sikli o'zgaruvchan (mutable) simulyatsiya ref'larida ishlaydi va har kadrda qayta chiziladi,
// shuning uchun React Compiler memoizatsiyasi bu faylda o'chirilgan.
//
// Landscape ko'rinish: dvigatel koordinatalari (x: 0..W eni, y: 0..H uzunligi) 90° buriladi.
// Ekranda X = (H - y) * s (bizning jamoa o'ngga hujum qiladi), Y = x * s.
import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { C } from '@/theme/colors';
import { SpriteFrame } from '@/components/PlayerSpriteAnimator';

import { GameState, GOAL_HALF, H, Sim, W } from './engine';

const STRIPES = 14;

/** Dvigatel nuqtasi -> ekran (maydon ichidagi) piksel. */
export const toScreen = (x: number, y: number, s: number) => ({ X: (H - y) * s, Y: x * s });

/** Statik gorizontal maydon chizmasi (faqat o'lcham o'zgarganda qayta chiziladi). */
export const PitchBackground = memo(function PitchBackground({ s }: { s: number }) {
  const line = '#ffffffd0';
  const len = H * s; // ekranda eni
  const wid = W * s; // ekranda bo'yi
  const boxL = 16.5 * s;
  const boxW = 40.3 * s;
  const smallL = 5.5 * s;
  const smallW = 18.3 * s;
  const goalDepth = 2.4 * s;
  return (
    <View style={[styles.abs, { left: 0, top: 0, width: len, height: wid }]}>
      {Array.from({ length: STRIPES }).map((_, i) => (
        <View
          key={i}
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: (i * len) / STRIPES,
            width: len / STRIPES + 1,
            backgroundColor: i % 2 ? '#2f8f3e' : '#28803a',
          }}
        />
      ))}
      <View style={[styles.abs, { left: 0, top: 0, width: len, height: wid, borderWidth: 2, borderColor: line }]} />
      <View style={[styles.abs, { left: len / 2 - 1, top: 0, width: 2, height: wid, backgroundColor: line }]} />
      <View
        style={[
          styles.abs,
          {
            left: len / 2 - 9.15 * s,
            top: wid / 2 - 9.15 * s,
            width: 18.3 * s,
            height: 18.3 * s,
            borderRadius: 9.15 * s,
            borderWidth: 2,
            borderColor: line,
          },
        ]}
      />
      {[0, 1].map((side) => (
        <View key={side} style={StyleSheet.absoluteFill} pointerEvents="none">
          <View
            style={[
              styles.abs,
              { top: (wid - boxW) / 2, width: boxL, height: boxW, borderWidth: 2, borderColor: line },
              side ? { left: len - boxL } : { left: 0 },
            ]}
          />
          <View
            style={[
              styles.abs,
              { top: (wid - smallW) / 2, width: smallL, height: smallW, borderWidth: 2, borderColor: line },
              side ? { left: len - smallL } : { left: 0 },
            ]}
          />
          <View
            style={[
              styles.abs,
              styles.goal,
              { top: (W / 2 - GOAL_HALF) * s, height: GOAL_HALF * 2 * s, width: goalDepth },
              side ? { left: len } : { left: -goalDepth },
            ]}
          />
        </View>
      ))}
    </View>
  );
});

function animOf(g: GameState, p: Sim): { anim: string; fps: number } {
  if (p.action === 'shoot') return { anim: 'shoot', fps: 16 };
  if (p.action === 'tackle') return { anim: 'tackle', fps: 14 };
  const sp = Math.hypot(p.vx, p.vy);
  if (g.ball.owner === p.idx) return { anim: 'dribble', fps: 6 + sp };
  if (sp > 6.5) return { anim: 'sprint', fps: 4 + sp };
  if (sp > 0.8) return { anim: 'walk', fps: 4 + sp * 1.5 };
  return { anim: 'idle', fps: 5 };
}

/** Dinamik qatlam: o'yinchilar (sprite) va to'p. Har kadrda yangilanadi. */
export function PitchEntities({ g, s, homeColor, awayColor }: { g: GameState; s: number; homeColor: string; awayColor: string }) {
  const size = 3.4 * s;
  const spr = 7 * s;
  const ball = g.ball;
  const b = toScreen(ball.x, ball.y, s);
  // ekran bo'yicha pastroqdagilar oldinda chizilsin
  const order = [...g.players].sort((a, c) => a.x - c.x);
  return (
    <>
      {order.map((p) => {
        const isMe = p.idx === g.controlled;
        const color = p.isGK ? (p.team === 0 ? '#FFD23F' : '#B06CFF') : p.team === 0 ? homeColor : awayColor;
        const { anim, fps } = animOf(g, p);
        const frame = Math.floor(g.time * fps + p.idx * 1.7);
        const pos = toScreen(p.x, p.y, s);
        const screenVx = -p.vy;
        return (
          <View key={p.idx} style={[styles.abs, { left: pos.X - size / 2, top: pos.Y - size / 2, width: size, height: size }]}>
            <View
              style={[
                styles.abs,
                {
                  width: size * 1.1,
                  height: size * 0.5,
                  borderRadius: size,
                  left: -size * 0.05,
                  top: size * 0.62,
                  borderColor: isMe ? C.accent : color,
                  backgroundColor: isMe ? '#3DF5A044' : '#00000040',
                  borderWidth: isMe ? 2.5 : 1.5,
                },
              ]}
            />
            <SpriteFrame
              sheet="moves"
              kit={p.team === 0 ? 'home' : 'away'}
              anim={anim}
              frame={frame}
              size={spr}
              flip={screenVx < -0.3 || (Math.abs(screenVx) <= 0.3 && p.team === 1)}
              style={{ position: 'absolute', left: size / 2 - spr / 2, top: size * 0.9 - spr }}
            />
            {isMe && (
              <Text numberOfLines={1} style={[styles.name, { top: size * 0.9 - spr - 12, width: 90, left: size / 2 - 45 }]}>
                {p.number} {p.name}
              </Text>
            )}
          </View>
        );
      })}
      {/* soya yerda qoladi, to'p esa balandligi (z) bo'yicha yuqoriga ko'tariladi */}
      <View
        style={[
          styles.abs,
          styles.ballShadow,
          { left: b.X - 0.6 * s + 2, top: b.Y - 0.3 * s + 3, width: 1.2 * s, height: 0.7 * s, borderRadius: s },
        ]}
      />
      <View
        style={[
          styles.abs,
          styles.ball,
          {
            left: b.X - 0.75 * s * (1 + ball.z * 0.04),
            top: b.Y - 0.75 * s - ball.z * s * 0.6,
            width: 1.5 * s * (1 + ball.z * 0.04),
            height: 1.5 * s * (1 + ball.z * 0.04),
            borderRadius: 2 * s,
          },
        ]}
      />
    </>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
  goal: { backgroundColor: '#ffffff30', borderWidth: 2, borderColor: '#fff' },
  name: { position: 'absolute', color: '#fff', fontSize: 10, fontWeight: '800', textAlign: 'center' },
  ball: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#222' },
  ballShadow: { backgroundColor: '#00000055' },
});
