import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { api } from '@/api/client';
import type { Fixture } from '@/api/types';
import { ClubBadge } from '@/components/ClubBadge';
import { Icon } from '@/components/Icon';
import { Button, ErrorView, Loading, Screen, styles as ui } from '@/components/ui';
import { errorKey, useCup } from '@/hooks/useGame';
import { useI18n } from '@/i18n/I18nProvider';
import { RULES } from '@/shared/rules';
import { C } from '@/theme/colors';

const ROUND_KEY = ['r16', 'r8', 'r4', 'final'] as const;

/** Kubok: 16 jamoa, bitta mag'lubiyat bilan chiqib ketiladi. Setka chapdan o'ngga. */
export default function CupScreen() {
  const { t } = useI18n();
  const cup = useCup();
  const [busy, setBusy] = useState(false);
  const c = cup.data;
  const prize = RULES.economy.cup_champion_reward;

  const restart = async () => {
    setBusy(true);
    try {
      cup.setData(await api.newCup());
    } catch (e) {
      Alert.alert(t('errorTitle'), t(errorKey(e)));
    } finally {
      setBusy(false);
    }
  };

  const side = (f: Fixture, home: boolean, team: string) => {
    const name = home ? f.home : f.away;
    const [a, b] = home ? [f.hg, f.ag] : [f.ag, f.hg];
    const pen = f.pens?.[home ? 0 : 1];
    const won = a != null && b != null && (a > b || (f.pens != null && f.pens[home ? 0 : 1] > f.pens[home ? 1 : 0]));
    const mine = name === team;
    return (
      <View style={s.side}>
        <ClubBadge name={name} size={18} mine={mine} />
        <Text numberOfLines={1} style={[s.name, a != null && !won && s.out, mine && { color: C.accent }]}>
          {name}
        </Text>
        <Text style={[s.goals, a != null && !won && s.out]}>
          {a ?? ''}
          {pen != null ? ` (${pen})` : ''}
        </Text>
      </View>
    );
  };

  return (
    <Screen>
      <View style={s.header}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('close')}>
          <Icon name="back" color={C.text} />
        </Pressable>
        <Icon name="cup" color={C.gold} />
        <View style={{ flex: 1 }}>
          <Text style={[ui.h1, { fontSize: 20 }]} numberOfLines={1}>
            {t('cup')} {c ? `· ${c.season}` : ''}
          </Text>
          <Text style={[ui.dim, { textAlign: 'left', fontSize: 12 }]} numberOfLines={1}>
            {!c
              ? ''
              : c.finished
                ? c.champion
                  ? t('cupWon')
                  : `${t('cupOut')} · ${t('cupWinner', { team: c.winner ?? '' })}`
                : `${t('nextMatch', { team: c.next_opponent ?? '' })} · ${t('cupPrize', { n: prize.dollars.toLocaleString('en-US'), g: prize.diamonds })}`}
          </Text>
        </View>
        {c ? (
          c.finished ? (
            <Button title={t('newCup')} variant="gold" loading={busy} onPress={restart} style={s.play} />
          ) : (
            <Button icon="play" title={t('playCup')} onPress={() => router.push({ pathname: '/match', params: { mode: 'cup' } })} style={s.play} />
          )
        ) : null}
      </View>
      {cup.loading && !c ? (
        <Loading />
      ) : cup.error && !c ? (
        <ErrorView error={cup.error} onRetry={cup.reload} />
      ) : c ? (
        <ScrollView contentContainerStyle={s.grid}>
          {ROUND_KEY.map((k, r) => {
            const games = c.fixtures.filter((f) => f.round === r);
            const slots = 8 >> r;
            return (
              <View key={k} style={s.col}>
                <Text style={[s.round, r === c.round && !c.finished && { color: C.accent }]}>{t(k)}</Text>
                <View style={s.games}>
                  {Array.from({ length: slots }, (_, i) => {
                    const f = games[i];
                    return (
                      <View key={i} style={[s.game, f && (f.home === c.team || f.away === c.team) && s.mine]}>
                        {f ? side(f, true, c.team) : <View style={s.side} />}
                        {f ? side(f, false, c.team) : <View style={s.side} />}
                      </View>
                    );
                  })}
                </View>
              </View>
            );
          })}
        </ScrollView>
      ) : null}
    </Screen>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 8, gap: 10 },
  play: { paddingVertical: 9 },
  grid: { flexDirection: 'row', gap: 10, paddingHorizontal: 14, paddingBottom: 20 },
  col: { flex: 1, gap: 6 },
  round: { color: C.gold, fontWeight: '900', fontSize: 12, textAlign: 'center' },
  games: { flex: 1, justifyContent: 'space-around', gap: 6 },
  game: { backgroundColor: C.panel, borderRadius: 10, borderWidth: 1, borderColor: C.border, paddingVertical: 3, paddingHorizontal: 6 },
  mine: { borderColor: C.accent, backgroundColor: C.accent + '18' },
  side: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 23 },
  name: { flex: 1, color: C.text, fontWeight: '700', fontSize: 12 },
  goals: { color: C.text, fontWeight: '900', fontSize: 12 },
  out: { color: C.textDim, fontWeight: '500' },
});
