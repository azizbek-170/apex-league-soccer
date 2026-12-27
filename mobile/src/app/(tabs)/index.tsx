import { LinearGradient } from 'expo-linear-gradient';
import { Href, router } from 'expo-router';
import { ReactNode, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { api } from '@/api/client';
import type { Player } from '@/api/types';
import { PlayerCard } from '@/components/PlayerCard';
import { PlayerSpriteAnimator } from '@/components/PlayerSpriteAnimator';
import { Button, CurrencyBar, ErrorView, Loading, Screen, styles as ui, usd } from '@/components/ui';
import { errorKey, useLeague, useLegends, useLineup, useProfile, useSquad } from '@/hooks/useGame';
import { useI18n } from '@/i18n/I18nProvider';
import type { TKey } from '@/i18n/translations';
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

function Tile({
  title,
  subtitle,
  colors,
  onPress,
  big,
  children,
}: {
  title: string;
  subtitle?: string;
  colors: [string, string];
  onPress: () => void;
  big?: boolean;
  children?: ReactNode;
}) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [{ flex: 1, opacity: pressed ? 0.85 : 1 }]}>
      <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[s.tile, big && { minHeight: 104 }]}>
        <View style={{ flex: 1, alignSelf: 'stretch' }}>
          <Text style={s.tileTitle}>{title}</Text>
          {subtitle ? <Text style={s.tileSub}>{subtitle}</Text> : null}
        </View>
        <View style={s.tileArt} pointerEvents="none">{children}</View>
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
    Alert.alert(p.name, `${t('price')}: ${usd(p.price)}`, [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('sign'),
        onPress: async () => {
          setBusy(p.id);
          try {
            await api.sign(p.id);
            await Promise.all([profile.reload(), squad.reload(), lineup.reload()]);
          } catch (e) {
            Alert.alert(t('errorTitle'), t(errorKey(e)));
          } finally {
            setBusy(null);
          }
        },
      },
    ]);
  };

  const leagueSub = lg
    ? lg.finished
      ? t('newSeason')
      : `${t('seasonN', { n: lg.season })} · ${t('round', { r: lg.round + 1, n: lg.rounds })}\n${t('nextMatch', {
          team: lg.next_opponent ?? '—',
        })}`
    : undefined;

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
        <Tile big title={t('careerLeague')} subtitle={leagueSub} colors={['#1a2a6c', '#0f7a5a']} onPress={() => go('/league')}>
          <PlayerSpriteAnimator anim="sprint" size={84} />
        </Tile>
        <View style={s.row}>
          <Tile
            title={t('quickMatch')}
            colors={['#6b1d2a', '#c2410c']}
            onPress={() => go({ pathname: '/match', params: { mode: 'quick' } })}>
            <PlayerSpriteAnimator anim="shoot" size={60} />
          </Tile>
          <Tile title={t('liveTransfers')} colors={['#3b1d6b', '#7c3aed']} onPress={() => go('/market')}>
            <PlayerSpriteAnimator kit="away" anim="dribble" size={60} />
          </Tile>
        </View>
        <View style={s.row}>
          <Tile
            title={t('manageTeam')}
            subtitle={`${t('formation')}: ${lineup.data?.formation ?? '—'}`}
            colors={['#0f3d5c', '#1e9bd8']}
            onPress={() => go('/squad')}
          />
          <Tile
            title={t('seasonPath')}
            subtitle={`${profile.data?.ap ?? 0} AP · ${t('tier', { n: profile.data?.ap_tier ?? 0 })}`}
            colors={['#5c4a0f', '#d4a017']}
            onPress={() => go('/rewards')}
          />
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
  legendRow: { flexDirection: 'row', justifyContent: 'space-around' },
  legendItem: { alignItems: 'center', gap: 4 },
  legendGroup: { color: C.textDim, fontSize: 10, fontWeight: '700' },
  priceBtn: { paddingVertical: 5, paddingHorizontal: 8, borderRadius: 10, minWidth: 74 },
  ownedTag: { color: C.accent, fontWeight: '800', fontSize: 12, paddingVertical: 6 },
  currencyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  team: { color: C.text, fontWeight: '800', flex: 1 },
  row: { flexDirection: 'row', gap: 10 },
  tile: { borderRadius: 16, padding: 12, minHeight: 84, flexDirection: 'row', alignItems: 'flex-end', overflow: 'hidden' },
  tileTitle: { color: '#fff', fontWeight: '900', fontSize: 17, zIndex: 1 },
  tileArt: { position: 'absolute', right: 6, bottom: 4 },
  tileSub: { color: '#ffffffcc', fontSize: 12, marginTop: 4 },
});
