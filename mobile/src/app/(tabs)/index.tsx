import { LinearGradient } from 'expo-linear-gradient';
import { Href, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { api } from '@/api/client';
import type { Player } from '@/api/types';
import { Icon, type IconName } from '@/components/Icon';
import { PlayerCard } from '@/components/PlayerCard';
import { Button, CurrencyBar, ErrorView, Loading, Screen, styles as ui, usd } from '@/components/ui';
import { errorKey, useCup, useLeague, useLegends, useLineup, useProfile, useSquad } from '@/hooks/useGame';
import { useI18n } from '@/i18n/I18nProvider';
import type { TKey } from '@/i18n/translations';
import { ask } from '@/lib/ask';
import { C } from '@/theme/colors';

function useCountdown(endsAt?: string) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(id);
  }, []);
  if (!endsAt) return { d: 0, h: 0 };
  const ms = Math.max(0, new Date(endsAt).getTime() - now);
  return { d: Math.floor(ms / 86400000), h: Math.floor((ms % 86400000) / 3600000) };
}

const GROUP_KEY = (pos: string): TKey =>
  ['CF', 'LW', 'RW'].includes(pos) ? 'attacker' : ['CM', 'CAM', 'CDM'].includes(pos) ? 'midfielder' : 'defender';

function Tile({ title, subtitle, colors, onPress, icon }: { title: string; subtitle?: string; colors: [string, string]; onPress: () => void; icon: IconName }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [{ flex: 1, opacity: pressed ? 0.85 : 1 }]}>
      <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.tile}>
        <View style={s.tileArt} pointerEvents="none">
          <Icon name={icon} size={76} color="#ffffff30" />
        </View>
        <Text style={s.tileTitle} numberOfLines={2}>{title}</Text>
        {subtitle ? <Text style={s.tileSub} numberOfLines={2}>{subtitle}</Text> : null}
      </LinearGradient>
    </Pressable>
  );
}

export default function Hub() {
  const { t } = useI18n();
  const profile = useProfile();
  const squad = useSquad();
  const legends = useLegends();
  const lineup = useLineup();
  const league = useLeague();
  const cup = useCup();
  const cd = useCountdown(legends.data?.ends_at);
  const [busy, setBusy] = useState<number | null>(null);

  if (profile.loading && !profile.data)
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  if (profile.error && !profile.data)
    return (
      <Screen>
        <ErrorView error={profile.error} onRetry={profile.reload} />
      </Screen>
    );

  const owned = new Set(squad.data?.map((p) => p.id));
  const starters = (lineup.data?.slots ?? []).flatMap((sl) => (sl.player ? [sl.player] : []));
  const teamRating = starters.length ? Math.round(starters.reduce((a, p) => a + p.rating, 0) / starters.length) : 0;
  const lg = league.data;
  const go = (href: Href) => router.push(href);

  const signLegend = (p: Player) => {
    ask(p.name, `${t('price')}: ${usd(p.price)}`, t('sign'), t('cancel'), async () => {
      setBusy(p.id);
      try {
        await api.sign(p.id);
        await Promise.all([profile.reload(), squad.reload(), lineup.reload()]);
      } catch (e) {
        Alert.alert(t('errorTitle'), t(errorKey(e)));
      } finally {
        setBusy(null);
      }
    });
  };

  const leagueSub = lg
    ? lg.finished
      ? t('newSeason')
      : `${t('seasonN', { n: lg.season })} · ${t('round', { r: lg.round + 1, n: lg.rounds })}\n${t('nextMatch', {
          team: lg.next_opponent ?? '—',
        })}`
    : undefined;

  const cp = cup.data;
  const cupSub = cp ? (cp.finished ? t(cp.champion ? 'cupWon' : 'cupOut') : `${t((['r16', 'r8', 'r4', 'final'] as const)[cp.round])}\n${t('nextMatch', { team: cp.next_opponent ?? '—' })}`) : undefined;

  return (
    <Screen>
      <ScrollView contentContainerStyle={s.content}>
        <View style={s.currencyRow}>
          <Text style={s.team} numberOfLines={1}>
            {profile.data?.team_name} · ★ {teamRating || '—'}
          </Text>
          <CurrencyBar dollars={profile.data?.dollars} diamonds={profile.data?.diamonds} />
        </View>
        <View style={s.columns}>
        {/* Chap ustun: 55 kunlik afsonalar bloki */}
        <View style={[s.legendBox, s.leftCol]}>
          <Text style={s.legendTitle}>★ {t('legendsTitle')}</Text>
          <Text style={s.legendTimer}>{t('legendsRefresh', { d: cd.d, h: cd.h })}</Text>
          {legends.loading ? (
            <Text style={ui.dim}>{t('loading')}</Text>
          ) : legends.error ? (
            <Button title={t('retry')} variant="ghost" onPress={legends.reload} />
          ) : (
            <View style={s.legendRow}>
              {legends.data?.legends.map((p) => (
                <View key={p.id} style={s.legendItem}>
                  <PlayerCard
                    player={p}
                    size="sm"
                    onPress={() => router.push({ pathname: '/player/[id]', params: { id: String(p.id) } })}
                  />
                  <Text style={s.legendGroup}>{t(GROUP_KEY(p.position))}</Text>
                  {owned.has(p.id) ? (
                    <Text style={s.ownedTag}>{t('owned')}</Text>
                  ) : (
                    <Button
                      title={usd(p.price)}
                      variant={p.fame === 'icon' ? 'gold' : 'ghost'}
                      style={s.priceBtn}
                      loading={busy === p.id}
                      onPress={() => signLegend(p)}
                    />
                  )}
                </View>
              ))}
            </View>
          )}
        </View>

        <View style={s.rightCol}>
        <View style={s.row}>
          <Tile icon="league" title={t('careerLeague')} subtitle={leagueSub} colors={['#1a2a6c', '#0f7a5a']} onPress={() => go('/league')} />
          <Tile icon="cup" title={t('cup')} subtitle={cupSub} colors={['#5c4a0f', '#b8860b']} onPress={() => go('/cup')} />
        </View>
        <View style={s.row}>
          <Tile icon="ball" title={t('quickMatch')} colors={['#6b1d2a', '#c2410c']} onPress={() => go({ pathname: '/match', params: { mode: 'quick' } })} />
          <Tile icon="cone" title={t('training')} subtitle={t('trainingHint')} colors={['#134e4a', '#0d9488']} onPress={() => go({ pathname: '/match', params: { mode: 'training' } })} />
        </View>
        <View style={s.row}>
          <Tile icon="swap" title={t('tabMarket')} colors={['#3b1d6b', '#7c3aed']} onPress={() => go('/market')} />
          <Tile icon="team" title={t('manageTeam')} subtitle={`${t('formation')}: ${lineup.data?.formation ?? '—'}`} colors={['#0f3d5c', '#1e9bd8']} onPress={() => go('/squad')} />
        </View>
        </View>
        </View>
        <Text style={[ui.dim, { fontSize: 11, marginTop: 6 }]}>{t('ratingRules')}</Text>
      </ScrollView>
    </Screen>
  );
}

const s = StyleSheet.create({
  content: { padding: 10, paddingBottom: 24, gap: 8 },
  columns: { flexDirection: 'row', gap: 10, alignItems: 'stretch' },
  leftCol: { width: '44%' },
  rightCol: { flex: 1, gap: 8 },
  legendBox: { backgroundColor: C.panel, borderRadius: 16, padding: 10, borderWidth: 1, borderColor: C.gold + '66' },
  legendTitle: { color: C.gold, fontWeight: '900', fontSize: 15 },
  legendTimer: { color: C.textDim, fontSize: 11, marginTop: 2, marginBottom: 8 },
  legendRow: { flexDirection: 'row', justifyContent: 'space-around', flexWrap: 'wrap', gap: 8 },
  legendItem: { alignItems: 'center', gap: 4 },
  legendGroup: { color: C.textDim, fontSize: 10, fontWeight: '700' },
  priceBtn: { paddingVertical: 5, paddingHorizontal: 8, borderRadius: 10, minWidth: 74 },
  ownedTag: { color: C.accent, fontWeight: '800', fontSize: 12, paddingVertical: 6 },
  currencyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  team: { color: C.text, fontWeight: '800', flex: 1 },
  row: { flexDirection: 'row', gap: 10 },
  tile: { borderRadius: 16, padding: 12, minHeight: 84, justifyContent: 'center', overflow: 'hidden', flex: 1 },
  tileTitle: { color: '#fff', fontWeight: '900', fontSize: 16, paddingRight: 20 },
  tileArt: { position: 'absolute', right: -8, bottom: -10 },
  tileSub: { color: '#ffffffcc', fontSize: 12, marginTop: 4 },
});
