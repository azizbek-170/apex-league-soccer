import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { api } from '@/api/client';
import type { OwnedPlayer } from '@/api/types';
import { PlayerPhoto } from '@/components/PlayerPhoto';
import { Silhouette } from '@/components/Silhouette';
import { Button, CurrencyBar, ErrorView, Loading, Screen, styles as ui } from '@/components/ui';
import { errorKey, useLineup, useProfile } from '@/hooks/useGame';
import { useI18n } from '@/i18n/I18nProvider';
import { autoLineup, FORMATIONS } from '@/shared/rules';
import { C, CARD_THEME } from '@/theme/colors';

type Sel = { kind: 'slot'; i: number } | { kind: 'bench'; id: number } | null;
type Draft = { formation: string; slots: (number | null)[] };

function Token({ p, pos, selected, w }: { p: OwnedPlayer | null; pos: string; selected: boolean; w: number }) {
  if (!p)
    return (
      <View style={[s.token, s.tokenEmpty, { width: w }, selected && s.sel]}>
        <Text style={s.tokenPos}>{pos}</Text>
        <Text style={s.tokenEmptyPlus}>+</Text>
      </View>
    );
  const theme = CARD_THEME[p.card];
  const gold = p.card === 'black' || p.is_legend;
  const wrongPos = p.position !== pos;
  return (
    <LinearGradient colors={theme.colors} style={[s.token, { width: w, borderColor: theme.border }, selected && s.sel]}>
      <View style={s.tokenTop}>
        <Text style={[s.tokenRating, { color: theme.text }]}>
          {p.rating}
          {p.star ? '★' : ''}
        </Text>
        <Text style={[s.tokenPos, { color: wrongPos ? '#ffb4b4' : theme.text }]}>{pos}</Text>
      </View>
      <View style={{ width: w * 0.55, height: w * 0.55, borderRadius: w * 0.275, overflow: 'hidden' }}>
        <PlayerPhoto
          url={p.photo_url}
          size={w * 0.55}
          name={p.name}
          fallback={<Silhouette size={w * 0.55} gold={gold} />}
        />
      </View>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[s.tokenName, { color: theme.text }]}>
        {p.name.split(' ').slice(-1)[0]}
      </Text>
    </LinearGradient>
  );
}

export default function ManageTeam() {
  const { t } = useI18n();
  const lineup = useLineup();
  const profile = useProfile();
  const { width, height } = useWindowDimensions();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [sel, setSel] = useState<Sel>(null);
  const [saving, setSaving] = useState(false);

  if (lineup.loading && !lineup.data)
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  if (lineup.error && !lineup.data)
    return (
      <Screen>
        <ErrorView error={lineup.error} onRetry={lineup.reload} />
      </Screen>
    );
  const data = lineup.data!;

  const all: OwnedPlayer[] = [...data.slots.flatMap((sl) => (sl.player ? [sl.player] : [])), ...data.bench];
  const byId = new Map(all.map((p) => [p.owned_id, p]));
  const cur: Draft = draft ?? { formation: data.formation, slots: data.slots.map((sl) => sl.player?.owned_id ?? null) };
  const shape = FORMATIONS[cur.formation];
  const inXI = new Set(cur.slots.filter((x): x is number => x != null));
  const bench = all.filter((p) => !inXI.has(p.owned_id)).sort((a, b) => b.rating - a.rating);
  const starters = cur.slots.flatMap((id) => (id != null && byId.get(id) ? [byId.get(id)!] : []));
  const teamRating = starters.length ? Math.round(starters.reduce((a, p) => a + p.rating, 0) / starters.length) : 0;

  // yotiq ekran: maydon chapda (gorizontal, hujum o'ngga), o'ngda boshqaruv va zaxira
  const pitchH = Math.max(200, height - 72);
  const pitchW = Math.min(pitchH * 1.45, width * 0.62);
  const tokenW = Math.min(58, pitchH / 5.4);

  const update = (d: Draft) => {
    setDraft(d);
    setSel(null);
  };

  const tapSlot = (i: number) => {
    if (!sel) return setSel({ kind: 'slot', i });
    const slots = [...cur.slots];
    if (sel.kind === 'slot') {
      if (sel.i === i) return setSel(null);
      [slots[sel.i], slots[i]] = [slots[i], slots[sel.i]];
    } else {
      slots[i] = sel.id;
    }
    update({ ...cur, slots });
  };

  const tapBench = (id: number) => {
    if (sel?.kind === 'slot') {
      const slots = [...cur.slots];
      slots[sel.i] = id;
      return update({ ...cur, slots });
    }
    setSel(sel?.kind === 'bench' && sel.id === id ? null : { kind: 'bench', id });
  };

  const changeFormation = (f: string) => {
    if (f === cur.formation) return;
    update({ formation: f, slots: autoLineup(f, starters) });
  };

  const save = async () => {
    const gk = shape.findIndex((sl) => sl.pos === 'GK');
    const keeper = byId.get(cur.slots[gk] ?? -1);
    if (keeper?.position !== 'GK' && all.some((p) => p.position === 'GK')) return Alert.alert(t('manageTeam'), t('errGoalkeeper'));
    setSaving(true);
    try {
      lineup.setData(await api.saveLineup(cur.formation, cur.slots));
      setDraft(null);
      setSel(null);
    } catch (e) {
      Alert.alert(t('errorTitle'), t(errorKey(e)));
    } finally {
      setSaving(false);
    }
  };

  const selected: OwnedPlayer | undefined =
    sel?.kind === 'slot' ? byId.get(cur.slots[sel.i] ?? -1) : sel?.kind === 'bench' ? byId.get(sel.id) : undefined;
  const openPlayer = (p: OwnedPlayer) =>
    router.push({ pathname: '/player/[id]', params: { id: String(p.id), owned: String(p.owned_id) } });

  return (
    <Screen>
      <View style={s.header}>
        <View style={{ flex: 1 }}>
          <Text style={[ui.h1, { fontSize: 20 }]} numberOfLines={1}>
            {t('manageTeam')}
          </Text>
          <Text style={[ui.dim, { textAlign: 'left' }]}>
            {t('teamRating')}: <Text style={{ color: C.gold, fontWeight: '900' }}>{teamRating}</Text>
          </Text>
        </View>
        <CurrencyBar dollars={profile.data?.dollars} diamonds={profile.data?.diamonds} />
      </View>
      <View style={s.body}>
        <LinearGradient
          colors={['#1f7a3a', '#165f2c']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={[s.pitch, { width: pitchW, height: pitchH }]}>
          <View style={s.midLineV} />
          <View
            style={[
              s.circle,
              { width: pitchH * 0.3, height: pitchH * 0.3, borderRadius: pitchH * 0.15, left: pitchW / 2 - pitchH * 0.15, top: pitchH * 0.35 },
            ]}
          />
          <View style={[s.box, { top: pitchH * 0.22, height: pitchH * 0.56, width: pitchW * 0.13, left: 0, borderLeftWidth: 0 }]} />
          <View style={[s.box, { top: pitchH * 0.22, height: pitchH * 0.56, width: pitchW * 0.13, right: 0, borderRightWidth: 0 }]} />
          {shape.map((slot, i) => {
            const p = byId.get(cur.slots[i] ?? -1) ?? null;
            return (
              <Pressable
                key={i}
                onPress={() => tapSlot(i)}
                onLongPress={() => p && openPlayer(p)}
                style={{
                  position: 'absolute',
                  left: Math.min(pitchW - tokenW - 2, Math.max(2, (slot.y / 100) * pitchW - tokenW / 2)),
                  top: Math.min(pitchH - tokenW * 1.3, Math.max(2, (slot.x / 100) * pitchH - tokenW * 0.65)),
                }}>
                <Token p={p} pos={slot.pos} w={tokenW} selected={sel?.kind === 'slot' && sel.i === i} />
              </Pressable>
            );
          })}
        </LinearGradient>

        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 24 }}>
        <View style={s.chips}>
          <Text style={[ui.dim, { alignSelf: 'center' }]}>{t('formation')}:</Text>
          {data.formations.map((f) => (
            <Pressable key={f} onPress={() => changeFormation(f)} style={[s.chip, cur.formation === f && s.chipOn]}>
              <Text style={[s.chipText, cur.formation === f && { color: '#06121a' }]}>{f}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={[ui.dim, { fontSize: 11, marginHorizontal: 10 }]}>{t('swapHint')}</Text>

        {selected ? (
          <View style={s.selBox}>
            <Text style={s.selName} numberOfLines={1}>
              {selected.name} · {selected.position} · {selected.rating}
            </Text>
            <Button icon="info" title="" variant="ghost" onPress={() => openPlayer(selected)} style={{ paddingVertical: 6 }} />
          </View>
        ) : null}

        <View style={s.actions}>
          <Button title={t('autoPick')} variant="ghost" style={{ flex: 1 }} onPress={() => update({ ...cur, slots: autoLineup(cur.formation, all) })} />
          <Button title={t('save')} style={{ flex: 1 }} disabled={!draft} loading={saving} onPress={save} />
        </View>
        {draft ? <Text style={[ui.dim, { color: C.gold, fontSize: 12 }]}>● {t('unsaved')}</Text> : null}

        <Text style={[ui.h2, { marginHorizontal: 10, marginTop: 10 }]}>
          {t('bench')} ({bench.length})
        </Text>
        <View style={s.bench}>
          {bench.map((p) => (
            <Pressable key={p.owned_id} onPress={() => tapBench(p.owned_id)} onLongPress={() => openPlayer(p)}>
              <Token p={p} pos={p.position} w={tokenW} selected={sel?.kind === 'bench' && sel.id === p.owned_id} />
            </Pressable>
          ))}
        </View>
        </ScrollView>
      </View>
    </Screen>
  );
}

const s = StyleSheet.create({
  // kartalar ichida yozuv uchun joy
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 6, gap: 8 },
  body: { flex: 1, flexDirection: 'row', gap: 8, paddingLeft: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 10, paddingBottom: 6 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border },
  chipOn: { backgroundColor: C.accent, borderColor: C.accent },
  chipText: { color: C.text, fontWeight: '800', fontSize: 12 },
  pitch: { borderRadius: 14, borderWidth: 2, borderColor: '#ffffff66', overflow: 'hidden' },
  midLineV: { position: 'absolute', top: 0, bottom: 0, left: '50%', width: 2, backgroundColor: '#ffffff55' },
  circle: { position: 'absolute', borderWidth: 2, borderColor: '#ffffff55' },
  box: { position: 'absolute', borderWidth: 2, borderColor: '#ffffff55' },
  token: { borderRadius: 8, borderWidth: 1.5, alignItems: 'center', paddingVertical: 2, overflow: 'hidden' },
  tokenEmpty: { backgroundColor: '#00000044', borderColor: '#ffffff66', borderStyle: 'dashed', height: 70, justifyContent: 'center' },
  tokenEmptyPlus: { color: '#fff', fontSize: 20, fontWeight: '300' },
  tokenTop: { flexDirection: 'row', justifyContent: 'space-between', alignSelf: 'stretch', paddingHorizontal: 3 },
  tokenRating: { fontWeight: '900', fontSize: 12 },
  tokenPos: { color: '#fff', fontWeight: '800', fontSize: 9 },
  tokenName: { fontWeight: '800', fontSize: 10, paddingHorizontal: 1, alignSelf: 'stretch', textAlign: 'center' },
  sel: { borderColor: '#FFE14D', borderWidth: 3, transform: [{ scale: 1.08 }] },
  selBox: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 10, marginTop: 8, backgroundColor: C.panel, borderRadius: 12, padding: 8 },
  selName: { color: C.text, fontWeight: '800', flex: 1 },
  actions: { flexDirection: 'row', gap: 8, marginHorizontal: 10, marginTop: 8 },
  bench: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 10, marginTop: 6 },
});
