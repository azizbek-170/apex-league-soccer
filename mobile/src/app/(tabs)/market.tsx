import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Animated, Easing, FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { api } from '@/api/client';
import { STAT_KEYS, type OwnedPlayer, type PackOption, type PackTier, type Player, type ScoutGroup, type TransferPlayer } from '@/api/types';
import { Icon } from '@/components/Icon';
import { PlayerCard } from '@/components/PlayerCard';
import { PlayerPhoto } from '@/components/PlayerPhoto';
import { Silhouette } from '@/components/Silhouette';
import { Button, CurrencyBar, ErrorView, Loading, Screen, styles as ui, usd } from '@/components/ui';
import { useAsync } from '@/hooks/useAsync';
import { errorKey, useMarket, usePacks, useProfile } from '@/hooks/useGame';
import { useI18n } from '@/i18n/I18nProvider';
import { ask } from '@/lib/ask';
import { C } from '@/theme/colors';

type Tab = 'live' | 'search' | 'scouts' | 'agents';
const TIER_KEY = { common: 'tierCommon', rare: 'tierRare', legendary: 'tierLegendary' } as const;
const TIER_COLOR: Record<PackTier, string> = { common: '#7d8aa0', rare: '#3fa8ff', legendary: '#f3c94b' };
const GROUPS: (ScoutGroup | undefined)[] = [undefined, 'attacker', 'midfielder', 'defender', 'goalkeeper'];
const GROUP_SHORT = { attacker: 'ATT', midfielder: 'MID', defender: 'DEF', goalkeeper: 'GK' } as const;
const LINE_LABEL = { ATT: 'attacker', MID: 'midfielder', DEF: 'defender', GK: 'goalkeeper' } as const;

export default function Market() {
  const { t } = useI18n();
  const [tab, setTab] = useState<Tab>('live');
  const market = useMarket();
  const packs = usePacks();
  const profile = useProfile();
  const [busy, setBusy] = useState<string | null>(null);
  const [group, setGroup] = useState<ScoutGroup | undefined>();
  const [revealed, setRevealed] = useState<{ player: OwnedPlayer; tier: PackTier } | null>(null);

  const run = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    try {
      await fn();
      await profile.reload();
    } catch (e) {
      Alert.alert(t('errorTitle'), t(errorKey(e)));
    } finally {
      setBusy(null);
    }
  };

  const confirm = (title: string, price: string, action: () => void) =>
    ask(title, `${t('price')}: ${price}`, t('confirm'), t('cancel'), action);

  const buy = (p: Player) =>
    run(`buy-${p.id}`, async () => {
      await api.buy(p.id);
      await market.reload();
    });

  const openPack = (kind: 'scouts' | 'agents', o: PackOption) =>
    run(`${kind}-${o.tier}`, async () => {
      const player = kind === 'scouts' ? await api.scout(o.tier, group) : await api.agent(o.tier);
      setRevealed({ player, tier: o.tier });
    });

  return (
    <Screen>
      <View style={s.header}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
          <View style={s.liveDot} />
          <Text style={[ui.h1, { fontSize: 20 }]} numberOfLines={1}>
            {t('tabMarket')}
          </Text>
        </View>
        <CurrencyBar dollars={profile.data?.dollars} diamonds={profile.data?.diamonds} />
      </View>
      <View style={s.tabs}>
        {(['live', 'search', 'scouts', 'agents'] as const).map((k) => (
          <Pressable key={k} onPress={() => setTab(k)} style={[s.tab, tab === k && s.tabOn]}>
            <Text style={[s.tabText, tab === k && { color: '#06121a' }]}>
              {k === 'live' ? t('tabMarket') : k === 'search' ? t('searchTab') : t(k)}
            </Text>
          </Pressable>
        ))}
      </View>

      {tab === 'search' ? (
        <Search dollars={profile.data?.dollars ?? 0} onBought={profile.reload} />
      ) : tab === 'live' ? (
        market.loading && !market.data ? (
          <Loading />
        ) : market.error && !market.data ? (
          <ErrorView error={market.error} onRetry={market.reload} />
        ) : (
          <ScrollView contentContainerStyle={{ padding: 10, paddingBottom: 24, gap: 8, flexDirection: 'row', flexWrap: 'wrap' }}>
            <Text style={[ui.dim, { textAlign: 'left', width: '100%' }]}>{t('marketRefresh')}</Text>
            {market.data?.slots.map((slot) => {
              const p = slot.player;
              return (
                <View key={slot.slot} style={[s.row, { width: '49.3%' }, slot.sold && { opacity: 0.55 }]}>
                  <PlayerCard
                    player={p}
                    size="sm"
                    onPress={() => router.push({ pathname: '/player/[id]', params: { id: String(p.id) } })}
                  />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={s.lineTag}>{t(LINE_LABEL[slot.line])}</Text>
                    <Text style={s.name} numberOfLines={1}>
                      {p.name}
                    </Text>
                    <Text style={[ui.dim, { textAlign: 'left' }]} numberOfLines={1}>
                      {p.position} · {p.club}
                    </Text>
                    <Text style={s.small}>
                      {t('baseRating')}: {p.base_rating} → {p.base_rating + p.max_level}★
                    </Text>
                    <View style={s.stats}>
                      {STAT_KEYS.map((k, i) => (
                        <View key={k} style={s.statCell}>
                          <Text style={s.statShort}>{t('statAbbr').split(',')[i]}</Text>
                          <Text style={[s.statVal, p.stats[k] >= 85 && { color: C.accent }]}>{p.stats[k]}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                  {slot.sold ? (
                    <Text style={s.owned}>{t('sold')}</Text>
                  ) : (
                    <Button
                      title={usd(p.price)}
                      variant={(profile.data?.dollars ?? 0) >= p.price ? 'primary' : 'ghost'}
                      loading={busy === `buy-${p.id}`}
                      onPress={() => confirm(p.name, usd(p.price), () => buy(p))}
                      style={{ minWidth: 86, paddingVertical: 10 }}
                    />
                  )}
                </View>
              );
            })}
          </ScrollView>
        )
      ) : packs.loading && !packs.data ? (
        <Loading />
      ) : packs.error && !packs.data ? (
        <ErrorView error={packs.error} onRetry={packs.reload} />
      ) : (
        <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40, gap: 12 }}>
          <Text style={[ui.dim, { textAlign: 'left' }]}>{t(tab === 'scouts' ? 'scoutsHint' : 'agentsHint')}</Text>
          {tab === 'scouts' ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {GROUPS.map((g) => (
                <Pressable key={g ?? 'any'} onPress={() => setGroup(g)} style={[s.chip, group === g && s.chipOn]}>
                  <Text style={[s.chipText, group === g && { color: '#06121a' }]}>{g ? t(g) : t('anyPosition')}</Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}
          {(tab === 'scouts' ? packs.data?.scouts : packs.data?.agents)?.map((o) => {
            const canPay =
              tab === 'scouts' ? (profile.data?.dollars ?? 0) >= o.price : (profile.data?.diamonds ?? 0) >= o.price;
            return (
              <View key={o.tier} style={[s.pack, { borderColor: TIER_COLOR[o.tier] }]}>
                <View style={[s.packIcon, { backgroundColor: TIER_COLOR[o.tier] }]}>
                  <Icon name={tab === 'scouts' ? 'search' : 'agent'} size={26} color="#06121a" />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[s.name, { color: TIER_COLOR[o.tier] }]}>{t(TIER_KEY[o.tier])}</Text>
                  <Text style={[ui.dim, { textAlign: 'left' }]}>
                    {t('ratingRange', { a: o.min_rating, b: o.max_rating })}
                  </Text>
                </View>
                <Button
                  title={tab === 'scouts' ? usd(o.price) : String(o.price)}
                  icon={tab === 'scouts' ? undefined : 'gem'}
                  variant={canPay ? (o.tier === 'legendary' ? 'gold' : 'primary') : 'ghost'}
                  loading={busy === `${tab}-${o.tier}`}
                  onPress={() =>
                    confirm(`${t(tab)} · ${t(TIER_KEY[o.tier])}`, tab === 'scouts' ? usd(o.price) : `${o.price} ${t('gems')}`, () => openPack(tab, o))
                  }
                  style={{ minWidth: 92, paddingVertical: 10 }}
                />
              </View>
            );
          })}
        </ScrollView>
      )}
      <Reveal data={revealed} onClose={() => setRevealed(null)} />
    </Screen>
  );
}

/** Barcha futbolchilar orasidan qidirish: bozordan qimmatroq, lekin istalgan futbolchi. */
function Search({ dollars, onBought }: { dollars: number; onBought: () => void }) {
  const { t } = useI18n();
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<ScoutGroup | undefined>();
  const [busy, setBusy] = useState<number | null>(null);
  const list = useAsync(() => api.transfers(query, group), [query, group]);
  useEffect(() => {
    const id = setTimeout(() => setQuery(q.trim()), 350); // har harfda so'rov yuborilmasin
    return () => clearTimeout(id);
  }, [q]);

  const buy = (p: TransferPlayer) =>
    ask(p.name, `${t('price')}: ${usd(p.direct_price)}`, t('confirm'), t('cancel'), async () => {
      setBusy(p.id);
      try {
        await api.buyDirect(p.id);
        onBought();
        await list.reload();
      } catch (e) {
        Alert.alert(t('errorTitle'), t(errorKey(e)));
      } finally {
        setBusy(null);
      }
    });

  return (
    <>
      <View style={s.searchRow}>
        <View style={s.searchBox}>
          <Icon name="search" size={18} color={C.textDim} />
          <TextInput value={q} onChangeText={setQ} placeholder={t('searchHint')} placeholderTextColor={C.textDim} maxLength={40} autoCorrect={false} style={s.searchInput} />
        </View>
        {GROUPS.map((g) => (
          <Pressable key={g ?? 'any'} onPress={() => setGroup(g)} style={[s.chip, group === g && s.chipOn]}>
            <Text style={[s.chipText, group === g && { color: '#06121a' }]}>{g ? GROUP_SHORT[g] : t('all')}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={[ui.dim, { textAlign: 'left', fontSize: 11, paddingHorizontal: 14 }]}>{t('directHint')}</Text>
      {list.error && !list.data ? (
        <ErrorView error={list.error} onRetry={list.reload} />
      ) : !list.data ? (
        <Loading />
      ) : (
        <FlatList
          data={list.data}
          keyExtractor={(p) => String(p.id)}
          numColumns={2}
          keyboardShouldPersistTaps="handled"
          columnWrapperStyle={{ gap: 8 }}
          contentContainerStyle={{ padding: 10, gap: 8, paddingBottom: 24 }}
          ListEmptyComponent={<Text style={ui.dim}>{t('noResults')}</Text>}
          renderItem={({ item: p }) => (
            <View style={[s.row, { flex: 0.5, padding: 8 }]}>
              <Pressable style={s.found} onPress={() => router.push({ pathname: '/player/[id]', params: { id: String(p.id) } })}>
                <PlayerPhoto url={p.photo_url} size={40} name={p.name} fallback={<Silhouette size={40} />} />
                <Text style={s.foundRating}>{p.rating}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={[s.name, { fontSize: 13 }]} numberOfLines={1}>{p.name}</Text>
                  <Text style={s.small} numberOfLines={1}>{p.position} · {p.club}</Text>
                </View>
              </Pressable>
              {p.owned ? (
                <Text style={s.owned}>{t('owned')}</Text>
              ) : (
                <Button title={usd(p.direct_price)} variant={dollars >= p.direct_price ? 'primary' : 'ghost'} loading={busy === p.id} onPress={() => buy(p)} style={{ paddingVertical: 8, paddingHorizontal: 10 }} />
              )}
            </View>
          )}
        />
      )}
    </>
  );
}

/** Karta ochilish animatsiyasi: orqa tomoni aylanib, futbolchi kartasi chiqadi. */
function Reveal({ data, onClose }: { data: { player: OwnedPlayer; tier: PackTier } | null; onClose: () => void }) {
  const { t } = useI18n();
  const [flip] = useState(() => new Animated.Value(0));
  const [glow] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!data) return;
    flip.setValue(0);
    glow.setValue(0);
    Animated.sequence([
      Animated.timing(glow, { toValue: 1, duration: 450, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.timing(flip, { toValue: 1, duration: 650, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
    ]).start();
  }, [data, flip, glow]);

  if (!data) return null;
  const color = TIER_COLOR[data.tier];
  const backRot = flip.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['0deg', '90deg', '90deg'] });
  const frontRot = flip.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['-90deg', '-90deg', '0deg'] });
  const scale = glow.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] });

  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <View style={s.overlay}>
        <Text style={[s.revealTitle, { color }]}>{t('newSigning')}</Text>
        <Animated.View style={{ transform: [{ scale }], alignItems: 'center', justifyContent: 'center', height: 260 }}>
          <Animated.View style={[s.cardBack, { borderColor: color, transform: [{ perspective: 800 }, { rotateY: backRot }] }]}>
            <Text style={[s.cardBackText, { color }]}>ALS</Text>
          </Animated.View>
          <Animated.View style={{ position: 'absolute', transform: [{ perspective: 800 }, { rotateY: frontRot }] }}>
            <PlayerCard player={data.player} size="lg" />
          </Animated.View>
        </Animated.View>
        <Text style={s.revealName}>
          {data.player.name} · {data.player.base_rating}
        </Text>
        <Button title={t('close')} onPress={onClose} style={{ minWidth: 140 }} />
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 14, gap: 8 },
  tabs: { flexDirection: 'row', gap: 6, paddingHorizontal: 14 },
  tab: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: C.panel,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: 'center',
  },
  tabOn: { backgroundColor: C.accent, borderColor: C.accent },
  tabText: { color: C.text, fontWeight: '800', fontSize: 12 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border },
  chipOn: { backgroundColor: C.accent, borderColor: C.accent },
  chipText: { color: C.text, fontWeight: '700', fontSize: 12 },
  searchRow: { flexDirection: 'row', gap: 6, paddingHorizontal: 14, paddingTop: 8, paddingBottom: 4, alignItems: 'center' },
  searchBox: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.bgAlt, borderRadius: 12, borderWidth: 1, borderColor: C.border, paddingHorizontal: 10 },
  searchInput: { flex: 1, minWidth: 0, color: C.text, paddingVertical: 8 },
  found: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  foundRating: { color: C.gold, fontWeight: '900', fontSize: 17 },
  liveDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#ff3b3b' },
  stats: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 4, gap: 2 },
  statCell: { width: '33%', flexDirection: 'row', gap: 3 },
  statShort: { color: C.textDim, fontSize: 10, fontWeight: '700' },
  statVal: { color: C.text, fontSize: 10, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.panel, borderRadius: 16, padding: 10 },
  lineTag: { color: C.gold, fontSize: 10, fontWeight: '900', textTransform: 'uppercase' },
  name: { color: C.text, fontWeight: '800', fontSize: 15 },
  small: { color: C.textDim, fontSize: 11 },
  owned: { color: C.accent, fontWeight: '800' },
  pack: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: C.panel,
    borderRadius: 16,
    padding: 12,
    borderWidth: 2,
  },
  packIcon: { width: 46, height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  overlay: { flex: 1, backgroundColor: 'rgba(3,8,14,0.92)', alignItems: 'center', justifyContent: 'center', gap: 18 },
  revealTitle: { fontSize: 24, fontWeight: '900' },
  revealName: { color: C.text, fontSize: 18, fontWeight: '800' },
  cardBack: {
    width: 150,
    height: 210,
    borderRadius: 16,
    borderWidth: 3,
    backgroundColor: '#0b1622',
    alignItems: 'center',
    justifyContent: 'center',
    backfaceVisibility: 'hidden',
  },
  cardBackText: { fontSize: 36, fontWeight: '900', letterSpacing: 4 },
});
