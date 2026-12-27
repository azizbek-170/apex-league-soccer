import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';

import { api, API_URL } from '@/api/client';
import { Button, Screen, styles as ui } from '@/components/ui';
import { errorKey, useProfile } from '@/hooks/useGame';
import { useI18n } from '@/i18n/I18nProvider';
import { LANGUAGES } from '@/i18n/translations';
import { ask } from '@/lib/ask';
import { clearMatch } from '@/lib/savedMatch';
import { loadPrefs, type Prefs, savePrefs } from '@/lib/prefs';
import { C } from '@/theme/colors';

export default function Settings() {
  const { t, lang, setLang } = useI18n();
  const profile = useProfile();
  const [edited, setName] = useState<string | null>(null);
  const name = edited ?? profile.data?.team_name ?? '';
  const [health, setHealth] = useState<string>('…');

  const ping = () =>
    api
      .health()
      .then((h) => setHealth(`${h.status} · ${h.players}`))
      .catch((e) => setHealth(t(errorKey(e))));
  const check = () => {
    setHealth('…');
    ping();
  };
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const put = (p: Partial<Prefs>) => savePrefs(p).then(setPrefs);
  useEffect(() => {
    loadPrefs().then(setPrefs);
    ping();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [code, setCode] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [dev, setDev] = useState(false);
  const fail = (e: unknown) => Alert.alert(t('errorTitle'), t(errorKey(e)));
  const makeCode = () => api.backupCode().then((r) => setCode(r.code)).catch(fail);
  const restore = () =>
    ask(t('restore'), t('restoreConfirm'), t('restore'), t('cancel'), async () => {
      try {
        await api.restore(typed.trim());
        // eski klubning tugamagan o'yinlari yangi klubga yozilmasin
        await Promise.all((['quick', 'league', 'cup', 'training'] as const).map(clearMatch));
        setTyped('');
        setCode(null);
        setName(null);
        await profile.reload();
        Alert.alert(t('saved'));
      } catch (e) {
        fail(e);
      }
    }, true);

  const save = async () => {
    try {
      await api.renameTeam(name.trim());
      await profile.reload();
      Alert.alert(t('saved'));
    } catch (e) {
      Alert.alert(t('errorTitle'), t(errorKey(e)));
    }
  };

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 14, gap: 18, paddingBottom: 40 }}>
        <Text style={ui.h1}>{t('tabSettings')}</Text>

        <View style={s.section}>
          <Text style={ui.h2}>{t('language')}</Text>
          <View style={s.langGrid}>
            {LANGUAGES.map((l) => (
              <Pressable key={l.code} onPress={() => setLang(l.code)} style={[s.lang, lang === l.code && s.langOn]}>
                <Text style={[s.langText, lang === l.code && { color: '#06121a' }]}>{l.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={s.section}>
          <Choice title={t('sound')} value={prefs?.sound} options={[[true, t('on')], [false, t('off')]]} onPick={(sound) => put({ sound })} />
          <Choice title={t('difficulty')} value={prefs?.level} options={[[0, t('easy')], [1, t('normal')], [2, t('hard')]]} onPick={(level) => put({ level })} />
          <Choice
            title={t('matchLength')}
            value={prefs?.minutes}
            options={[2, 3, 5, 8].map((n) => [n, t('minutesN', { n })] as [number, string])}
            onPick={(minutes) => put({ minutes })}
          />
          <Choice title={t('graphics')} value={prefs?.graphics} options={[[0, t('auto')], [1, t('low')], [2, t('high')]]} onPick={(graphics) => put({ graphics })} />
          <Choice title={t('padSize')} value={prefs?.pad} options={[[0.85, t('small')], [1, t('normal')], [1.2, t('big')]]} onPick={(pad) => put({ pad })} />
        </View>

        <View style={s.section}>
          <Text style={ui.h2}>{t('teamName')}</Text>
          <TextInput value={name} onChangeText={setName} maxLength={24} style={s.input} placeholderTextColor={C.textDim} />
          <Button title={t('save')} onPress={save} disabled={name.trim().length < 2} />
        </View>

        <View style={s.section}>
          <Text style={ui.h2}>{t('backupTitle')}</Text>
          <Text style={[ui.dim, { textAlign: 'left' }]}>{t('backupHint')}</Text>
          {code ? (
            <View style={s.codeRow}>
              <Text selectable style={s.code}>{code}</Text>
              <Button title={t('share')} variant="ghost" onPress={() => Share.share({ message: code }).catch(() => {})} />
            </View>
          ) : (
            <Button title={t('makeCode')} variant="ghost" onPress={makeCode} />
          )}
          {code ? <Text style={[ui.dim, { textAlign: 'left' }]}>{t('codeNote')}</Text> : null}
          <View style={s.codeRow}>
            <TextInput value={typed} onChangeText={setTyped} placeholder={t('enterCode')} placeholderTextColor={C.textDim} autoCapitalize="characters" autoCorrect={false} maxLength={20} style={[s.input, { flex: 1 }]} />
            <Button title={t('restore')} onPress={restore} disabled={typed.replace(/[^a-z0-9]/gi, '').length < 12} />
          </View>
        </View>

        <View style={s.section}>
          <Button title={t('photoCredits')} variant="ghost" onPress={() => router.push('/credits')} />
          <Button title={t('advanced')} variant="ghost" onPress={() => setDev((v) => !v)} />
          {dev ? (<>
          <Text style={ui.h2}>{t('apiServer')}</Text>
          <Text style={s.mono}>{API_URL || '—'}</Text>
          <Text style={ui.dim}>{health}</Text>
          <Button title={t('retry')} variant="ghost" onPress={check} />
          <Text style={ui.h2}>{t('database')}</Text>
          <Text style={s.mono}>{profile.data?.dataset ?? '—'}</Text>
          {profile.data?.dataset === 'real' ? <Text style={[ui.dim, { textAlign: 'left' }]}>{t('realDataNotice')}</Text> : null}
          </>) : null}
        </View>

        <Text style={[ui.dim, { fontSize: 11 }]}>{t('ratingRules')}</Text>
        <Text style={[ui.dim, { fontSize: 11 }]}>Apex League Soccer · v1.0.0</Text>
      </ScrollView>
    </Screen>
  );
}

function Choice<T extends string | number | boolean>({ title, value, options, onPick }: { title: string; value?: T; options: [T, string][]; onPick: (v: T) => void }) {
  return (
    <>
      <Text style={ui.h2}>{title}</Text>
      <View style={s.langGrid}>
        {options.map(([v, label]) => (
          <Pressable key={String(v)} onPress={() => onPick(v)} style={[s.lang, value === v && s.langOn]}>
            <Text style={[s.langText, value === v && { color: '#06121a' }]}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </>
  );
}

const s = StyleSheet.create({
  section: { backgroundColor: C.panel, borderRadius: 16, padding: 14, gap: 10 },
  langGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  lang: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: C.panelHi },
  langOn: { backgroundColor: C.accent },
  langText: { color: C.text, fontWeight: '700' },
  input: { backgroundColor: C.bgAlt, color: C.text, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: C.border },
  codeRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  code: { flex: 1, color: C.gold, fontSize: 22, fontWeight: '900', letterSpacing: 2, textAlign: 'center' },
  mono: { color: C.text, fontFamily: 'monospace' },
});
