'use no memo';
// O'yin sikli o'zgaruvchan (mutable) simulyatsiya ref'larida ishlaydi va har kadrda qayta chiziladi,
// shuning uchun React Compiler memoizatsiyasi bu faylda o'chirilgan.
import * as Haptics from 'expo-haptics';
import { memo, useRef, useState } from 'react';
import { GestureResponderEvent, LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';

import { C } from '@/theme/colors';

/** Ekran koordinatalaridagi boshqaruv holati (o'yin sikli uni dvigatelga o'giradi). */
export type PadState = {
  /** joystick: -1..1, o'ng va past musbat */
  sx: number;
  sy: number;
  /** bosildi (juda qisqa bosish ham kamida bitta kadrda ko'rinishi uchun; o'yin sikli tozalaydi) */
  a: boolean;
  b: boolean;
  c: boolean;
  /** hozir ushlab turilgan tugmalar */
  held: Record<Btn, boolean>;
};

export const emptyPad = (): PadState => ({ sx: 0, sy: 0, a: false, b: false, c: false, held: { a: false, b: false, c: false } });

type Btn = 'a' | 'b' | 'c';
type Props = {
  padRef: React.MutableRefObject<PadState>;
  labels: Record<Btn, string>;
  hint: string;
};

/** Brauzerda locationX yo'q; panel butun ekranni egallagani uchun pageX ham to'g'ri keladi. */
const at = (t: { locationX?: number; locationY?: number; pageX: number; pageY: number }) => ({
  x: t.locationX ?? t.pageX,
  y: t.locationY ?? t.pageY,
});

const R = 56; // joystick radiusi (px)
const BTN: Record<Btn, { dx: number; dy: number; r: number; color: string; border: string }> = {
  a: { dx: 78, dy: 86, r: 44, color: '#dc2626', border: '#fca5a5' },
  b: { dx: 178, dy: 60, r: 34, color: '#1d4ed8', border: '#93c5fd' },
  c: { dx: 92, dy: 196, r: 34, color: '#ca8a04', border: '#fde68a' },
};

/**
 * Landscape multi-touch boshqaruv: chap yarmida suzuvchi joystick, o'ng pastda A / B / C.
 * Har bir barmoq (touch identifier) alohida kuzatiladi, shuning uchun yugurib turib bir vaqtda
 * zarba berish yoki B'ni ushlab pressing qilish mumkin.
 */
function ControlPadView({ padRef, labels, hint }: Props) {
  const size = useRef({ w: 1, h: 1 });
  const joyId = useRef<string | null>(null);
  const btnTouch = useRef<Record<string, Btn>>({});
  const [joy, setJoy] = useState<{ ox: number; oy: number; kx: number; ky: number } | null>(null);
  const [down, setDown] = useState<Record<Btn, boolean>>({ a: false, b: false, c: false });

  const onLayout = (e: LayoutChangeEvent) => {
    size.current = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height };
  };

  const center = (b: Btn) => ({ x: size.current.w - BTN[b].dx, y: size.current.h - BTN[b].dy });

  const hitButton = (x: number, y: number): Btn | null => {
    let best: Btn | null = null;
    let bestD = Infinity;
    for (const b of ['a', 'b', 'c'] as Btn[]) {
      const c = center(b);
      const d = Math.hypot(x - c.x, y - c.y);
      // tugma atrofida biroz kattaroq bosish zonasi
      if (d < BTN[b].r + 22 && d < bestD) {
        best = b;
        bestD = d;
      }
    }
    return best;
  };

  const moveJoy = (x: number, y: number) => {
    setJoy((j) => {
      if (!j) return j;
      let dx = x - j.ox;
      let dy = y - j.oy;
      const d = Math.hypot(dx, dy);
      if (d > R) {
        dx = (dx / d) * R;
        dy = (dy / d) * R;
      }
      padRef.current.sx = dx / R;
      padRef.current.sy = dy / R;
      return { ...j, kx: j.ox + dx, ky: j.oy + dy };
    });
  };

  const onStart = (e: GestureResponderEvent) => {
    for (const t of e.nativeEvent.changedTouches) {
      const { x, y } = at(t);
      const id = String(t.identifier);
      const b = x > size.current.w / 2 ? hitButton(x, y) : null;
      if (b) {
        btnTouch.current[id] = b;
        padRef.current[b] = true;
        padRef.current.held[b] = true;
        setDown((s) => ({ ...s, [b]: true }));
        if (b === 'a') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
        else Haptics.selectionAsync().catch(() => {});
      } else if (x < size.current.w / 2 && joyId.current == null) {
        joyId.current = id;
        setJoy({ ox: x, oy: y, kx: x, ky: y });
      }
    }
  };

  const onMove = (e: GestureResponderEvent) => {
    for (const t of e.nativeEvent.changedTouches) {
      if (String(t.identifier) === joyId.current) {
        const { x, y } = at(t);
        moveJoy(x, y);
      }
    }
  };

  const release = (id: string) => {
    if (id === joyId.current) {
      joyId.current = null;
      padRef.current.sx = 0;
      padRef.current.sy = 0;
      setJoy(null);
    }
    const b = btnTouch.current[id];
    if (b) {
      delete btnTouch.current[id];
      padRef.current.held[b] = false;
      setDown((s) => ({ ...s, [b]: false }));
    }
  };

  const onEnd = (e: GestureResponderEvent) => {
    for (const t of e.nativeEvent.changedTouches) release(String(t.identifier));
    if (e.nativeEvent.touches.length === 0) {
      // xavfsizlik: barcha barmoqlar ko'tarilgan bo'lsa hammasini tozalaymiz
      for (const id of Object.keys(btnTouch.current)) release(id);
      if (joyId.current) release(joyId.current);
    }
  };

  return (
    <View
      style={StyleSheet.absoluteFill}
      onLayout={onLayout}
      onTouchStart={onStart}
      onTouchMove={onMove}
      onTouchEnd={onEnd}
      onTouchCancel={onEnd}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {joy ? (
          <>
            <View style={[styles.base, { left: joy.ox - R, top: joy.oy - R }]} />
            <View style={[styles.knob, { left: joy.kx - 26, top: joy.ky - 26 }]} />
          </>
        ) : (
          <>
            <View style={[styles.base, styles.baseIdle, { left: 40, bottom: 34 }]} />
            <Text style={styles.hint}>{hint}</Text>
          </>
        )}
        {(['a', 'b', 'c'] as Btn[]).map((b) => {
          const cfg = BTN[b];
          return (
            <View
              key={b}
              style={[
                styles.btn,
                {
                  right: cfg.dx - cfg.r,
                  bottom: cfg.dy - cfg.r,
                  width: cfg.r * 2,
                  height: cfg.r * 2,
                  borderRadius: cfg.r,
                  backgroundColor: cfg.color + '66',
                  borderColor: cfg.border + 'cc',
                },
                down[b] && styles.btnDown,
              ]}>
              <Text style={styles.btnKey}>{b.toUpperCase()}</Text>
              <Text style={styles.btnText} numberOfLines={1}>
                {labels[b]}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

/** Har kadrda qayta chizilmasin: faqat yozuvlar o'zgarganda yangilanadi. */
export const ControlPad = memo(
  ControlPadView,
  (a, b) => a.hint === b.hint && a.labels.a === b.labels.a && a.labels.b === b.labels.b && a.labels.c === b.labels.c,
);

const styles = StyleSheet.create({
  hint: {
    position: 'absolute',
    left: 12,
    bottom: 6,
    width: '36%',
    color: '#ffffffaa',
    fontSize: 10,
    fontWeight: '700',
    textShadowColor: '#000',
    textShadowRadius: 3,
  },
  base: {
    position: 'absolute',
    width: R * 2,
    height: R * 2,
    borderRadius: R,
    borderWidth: 2,
    borderColor: '#ffffff50',
    backgroundColor: '#ffffff14',
  },
  baseIdle: { opacity: 0.45 },
  knob: { position: 'absolute', width: 52, height: 52, borderRadius: 26, backgroundColor: C.accent, opacity: 0.9 },
  btn: { position: 'absolute', alignItems: 'center', justifyContent: 'center', borderWidth: 3 },
  btnDown: { transform: [{ scale: 0.88 }], opacity: 0.75 },
  btnKey: { color: '#fff', fontWeight: '900', fontSize: 18, lineHeight: 20 },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 9 },
});
