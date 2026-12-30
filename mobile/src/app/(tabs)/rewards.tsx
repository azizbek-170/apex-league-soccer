import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, FlatList, StyleSheet, Text, View } from 'react-native';

import { api } from '@/api/client';
import { Icon } from '@/components/Icon';
import { PlayerCard } from '@/components/PlayerCard';
import { Button, CurrencyBar, ErrorView, Loading, Screen, styles as ui, usd } from '@/components/ui';
import { errorKey, useAp, useProfile } from '@/hooks/useGame';
import { useI18n } from '@/i18n/I18nProvider';
import { C } from '@/theme/colors';

/** Apex Point (AP) sovg'a yo'li: 55 kunlik sikl, oxirgi bosqichlarda legendalar. */
export default function ApPathScreen() {
  const { t } = useI18n();
  const path = useAp();
  const profile = useProfile();
  const [busy, setBusy] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const claim = async (tier: number) => {
    setBusy(tier);
    try {
      path.setData(await api.claimAp(tier));
      await profile.reload();
    } catch (e) {
      Alert.alert(t('errorTitle'), t(errorKey(e)));
    } finally {
      setBusy(null);
    }
  };

  const tiers = path.data?.tiers ?? [];
  const ap = path.data?.ap ?? 0;
  const maxAp = tiers.length ? tiers[tiers.length - 1].ap : 1;
  const ms = path.data ? Math.max(0, new Date(path.data.ends_at).getTime() - now) : 0;
  const d = Math.floor(ms / 86400000);
  const h = Math.floor((ms % 86400000) / 3600000);

  return (
    <Screen>
      <View style={s.header}>
        <Text style={[ui.h1, { flex: 1, fontSize: 20 }]} numberOfLines={1}>
          {t('seasonPath')}
        </Text>
        <CurrencyBar dollars={profile.data?.dollars} diamonds={profile.data?.diamonds} />
      </View>
      {path.loading && !path.data ? (
        <Loading />
      ) : path.error && !path.data ? (
        <ErrorView error={path.error} onRetry={path.reload} />
      ) : (
        <>
          <View style={s.apBox}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={s.apText}>
                {ap} / {maxAp} AP
              </Text>
              <Text style={ui.dim}>{t('apEnds', { d, h })}</Text>
            </View>
            <View style={s.track}>
              <View style={[s.fill, { width: `${Math.min(100, (ap / maxAp) * 100)}%` }]} />
            </View>
          </View>
          <FlatList
            data={tiers}
            keyExtractor={(x) => String(x.tier)}
            contentContainerStyle={{ padding: 14, paddingBottom: 40, gap: 8 }}
            refreshing={path.loading}
            onRefresh={path.reload}
            renderItem={({ item }) => (
              <View
                style={[
                  s.row,
                  item.legend && s.legendRow,
                  item.unlocked && !item.claimed && { borderColor: C.gold },
                ]}>
                <View style={[s.badge, item.unlocked && { backgroundColor: C.gold }]}>
                  <Text style={[s.badgeText, item.unlocked && { color: '#06121a' }]}>{item.tier}</Text>
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={s.tierTitle}>{item.legend ? `★ ${t('legendReward')}` : t('tier', { n: item.tier })}</Text>
                  <Text style={[ui.dim, { textAlign: 'left' }]}>
                    {item.legend_player
                      ? `${item.legend_player.name} · ${item.legend_player.position}`
                      : item.dollars
                        ? `+${usd(item.dollars)}`
                        : `+${item.diamonds} ${t('gems')}`}
                    {'  '}({item.ap} AP)
                  </Text>
                </View>
                {item.legend_player ? (
                  <PlayerCard
                    player={item.legend_player}
                    size="sm"
                    onPress={() =>
                      router.push({ pathname: '/player/[id]', params: { id: String(item.legend_player!.id) } })
                    }
                  />
                ) : null}
                {item.claimed ? (
                  <Icon name="check" color={C.accent} />
                ) : item.unlocked ? (
                  <Button title={t('claim')} variant="gold" loading={busy === item.tier} onPress={() => claim(item.tier)} style={s.btn} />
                ) : (
                  <Icon name="lock" size={18} color={C.textDim} />
                )}
              </View>
            )}
          />
        </>
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 14, gap: 8 },
  apBox: { marginHorizontal: 14, backgroundColor: C.panel, borderRadius: 14, padding: 12, gap: 8 },
  apText: { color: C.text, fontWeight: '800' },
  track: { height: 10, backgroundColor: C.panelHi, borderRadius: 5, overflow: 'hidden' },
  fill: { height: 10, backgroundColor: C.gold, borderRadius: 5 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: C.panel,
    borderRadius: 14,
    padding: 10,
    borderWidth: 1,
    borderColor: C.border,
  },
  legendRow: { backgroundColor: '#2a2410' },
  badge: { width: 36, height: 36, borderRadius: 18, backgroundColor: C.panelHi, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: C.text, fontWeight: '900' },
  tierTitle: { color: C.text, fontWeight: '800' },
  btn: { paddingVertical: 8, minWidth: 72 },
});
