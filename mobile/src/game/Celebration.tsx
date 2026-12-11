import { useEffect, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';

import { CELEBRATION_ANIMS, PlayerSpriteAnimator, type Kit } from '@/components/PlayerSpriteAnimator';
import { useI18n } from '@/i18n/I18nProvider';
import type { TKey } from '@/i18n/translations';
import { C } from '@/theme/colors';

/** CELEBRATION_ANIMS bilan bir xil tartib: knee_slide, jump, arms_wide, team, corner_flag, backflip. */
export const CELEBRATIONS: TKey[] = ['celebSlide', 'celebJump', 'celebArmsWide', 'celebTeam', 'celebCorner', 'celebBackflip'];

/** Gol nishonlash: 6 xil sprite animatsiyasi (tools/sprites/make_sprites.py). */
export function Celebration({ kind, scorer, mine, kit }: { kind: number; scorer: string; mine: boolean; kit: Kit }) {
  const { t } = useI18n();
  const [pop] = useState(() => new Animated.Value(0));
  const k = ((kind % CELEBRATION_ANIMS.length) + CELEBRATION_ANIMS.length) % CELEBRATION_ANIMS.length;

  useEffect(() => {
    Animated.spring(pop, { toValue: 1, friction: 4, tension: 80, useNativeDriver: true }).start();
  }, [pop]);

  return (
    <View style={styles.overlay} pointerEvents="none">
      <Animated.Text style={[styles.goal, { color: mine ? C.accent : C.away, transform: [{ scale: pop }, { rotate: '-6deg' }] }]}>
        {t('goal')}
      </Animated.Text>
      <PlayerSpriteAnimator sheet="celebrations" kit={kit} anim={CELEBRATION_ANIMS[k]} size={170} />
      <Text style={styles.scorer}>{scorer}</Text>
      <Text style={styles.kind}>{t(CELEBRATIONS[k])}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#0b102099',
    alignItems: 'center',
    justifyContent: 'center',
  },
  goal: { fontSize: 64, fontWeight: '900', letterSpacing: 2, textShadowColor: '#000', textShadowRadius: 12 },
  scorer: { color: '#fff', fontSize: 22, fontWeight: '900', marginTop: 6 },
  kind: { color: C.textDim, fontSize: 14, marginTop: 4 },
});
