'use no memo';
// O'yin sikli o'zgaruvchan (mutable) simulyatsiya ref'larida ishlaydi va har kadrda qayta chiziladi,
// shuning uchun React Compiler memoizatsiyasi bu faylda o'chirilgan.
import Constants from 'expo-constants';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as ScreenOrientation from 'expo-screen-orientation';
import { BackHandler, Linking, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { WebView } from 'react-native-webview';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { api, API_URL, ApiError } from '@/api/client';
import type { MatchMode, MatchReward } from '@/api/types';
import { Button, ErrorView, Loading } from '@/components/ui';
import { Celebration } from '@/game/Celebration';
import { ControlPad, emptyPad, type PadState } from '@/game/ControlPad';
import { attackingButtons, createGame, type GameState, H, type Input, minuteOf, step } from '@/game/engine';
import { camBounds, makeCam, MiniMap, project, StadiumBackground, StadiumEntities } from '@/game/Stadium';
import Match3D, { type Match3DText, type Perf, type Summary } from '@/game3d/Match3D';
import { useAsync } from '@/hooks/useAsync';
import { errorKey } from '@/hooks/useGame';
import { useI18n } from '@/i18n/I18nProvider';
import { ask } from '@/lib/ask';
import { clearMatch, loadMatch, newMatchKey, type SavedMatch, saveMatch } from '@/lib/savedMatch';
import { loadPrefs, type Prefs, savePrefs } from '@/lib/prefs';
import { C } from '@/theme/colors';

type Teams = SavedMatch & { prefs: Prefs };

const SKY = ['day', 'night', 'evening', 'day', 'rain', 'night'] as const;
/** Ob-havo o'yin kalitidan kelib chiqadi: davom ettirilgan o'yinda ham o'zgarmaydi. */
const skyOf = (key: string) => SKY[[...key].reduce((s, c) => s + c.charCodeAt(0), 0) % SKY.length];

const MODES: MatchMode[] = ['quick', 'league', 'cup', 'training'];

export default function MatchScreen() {
  const { t } = useI18n();
  const params = useLocalSearchParams<{ mode?: string }>();
  const mode: MatchMode = MODES.find((m) => m === params.mode) ?? 'quick';
  const [flat, setFlat] = useState(false); // WebGL yo'q telefonlar uchun eski 2D ko'rinish
  const teams = useAsync<Teams>(
    async () => {
      const [saved, prefs] = await Promise.all([loadMatch(mode), loadPrefs()]);
      if (saved?.score) return { ...saved, prefs };
      const [home, opp, me, lineup] = await Promise.all([api.matchLineup(), api.opponent(mode), api.me(), api.lineup()]);
      // uzilgan o'yin davom etadi; liga almashgan bo'lsa eski raqib bilan emas
      if (saved?.state && (mode === 'quick' || mode === 'training' || saved.opponentName === opp.name)) return { ...saved, bench: saved.bench ?? [], prefs };
      return {
        key: newMatchKey(),
        state: null,
        score: null,
        prefs,
        bench: lineup.bench,
        home,
        homeFormation: me.formation,
        away: opp.players,
        awayFormation: opp.formation,
        teamName: me.team_name,
        opponentName: opp.name,
        mode,
      };
    },
    [mode],
    false,
  );

  if (teams.loading) return <View style={s.root}><Loading /></View>;
  if (teams.error || !teams.data)
    return (
      <View style={s.root}>
        <ErrorView error={teams.error} onRetry={teams.reload} />
        <Button title={t('backHome')} variant="ghost" onPress={() => router.back()} style={{ margin: 20 }} />
      </View>
    );
  if (teams.data.score) return <View style={s.root}><ResultView score={teams.data.score} match={teams.data} /></View>;
  return flat ? <Match teams={teams.data} /> : <MatchWorld teams={teams.data} onFail={() => setFlat(true)} />;
}

/** Telefon logini ko'rib bo'lmaydi: 3D oyna qaysi bosqichga yetgani server jurnaliga yoziladi (faqat ishlab chiqishda). */
const trace = (step: string) => {
  if (__DEV__ && Platform.OS !== 'web') fetch(`${API_URL}/health?step=${encodeURIComponent(step.slice(0, 300))}`).catch(() => {});
};
/** Sahifa ochilgani va undagi xatolar shu orqali ilovaga aytiladi. */
const PAGE_PROBE = `if(!window.__als){window.__als=1;var p=function(s){try{window.ReactNativeWebView.postMessage(JSON.stringify({type:'als',data:s}))}catch(e){}};
window.addEventListener('error',function(e){p('xato: '+(e.message||('yuklanmadi '+((e.target||{}).src||''))))},true);
window.addEventListener('unhandledrejection',function(e){p('xato: '+((e.reason||{}).message||e.reason))});p('sahifa');}`;
/** Expo Go'da sahifa manzili API kabi Metro manzilidan olinadi: standart yo'l ba'zan localhost'ga tushib qoladi. */
const PAGE_URL =
  __DEV__ && Platform.OS !== 'web' && Constants.expoConfig?.hostUri
    ? `http://${Constants.expoConfig.hostUri.split('/')[0]}/_expo/@dom/Match3D.tsx?file=./src/game3d/Match3D.tsx`
    : undefined;
const PAGE_WAIT = 8000;
const READY_WAIT = 60000;
/** Internetsiz eng oddiy sahifa: u ham javob bermasa, telefondagi WebView'ning o'zi ishlamayapti. */
const PLAIN = { html: '<script>window.ReactNativeWebView.postMessage(navigator.userAgent)</script>' };

/** 3D o'yin (WebView ichida WebGL) va uning ustidagi native natija ekrani. */
function MatchWorld({ teams, onFail }: { teams: Teams; onFail: () => void }) {
  const { t } = useI18n();
  const inset = useSafeAreaInsets();
  const [ready, setReady] = useState(false);
  const [score, setScore] = useState<[number, number] | null>(null);
  const [pauseSignal, setPauseSignal] = useState(0);
  // 0: Expo WebView, 1: react-native-webview. Birinchisi jim qolsa, ikkinchisi sinaladi
  const [view, setView] = useState<0 | 1>(0);
  const [round, setRound] = useState(0);
  const [stuck, setStuck] = useState<string | null>(null);
  const opened = useRef(false);
  const lastError = useRef('');
  const alive = useRef(false);
  useEffect(() => {
    if (ready || Platform.OS === 'web') return;
    opened.current = false;
    trace(`boshlandi v${view} ${PAGE_URL ?? 'ichki'}`);
    // Telefondagi WebView umuman ishlaydimi: javob kelmasa, muammo sahifada emas
    trace(`telefon android=${Platform.Version} expo=${Constants.expoVersion}`);
    const a = setTimeout(() => {
      if (opened.current) return;
      if (view === 1) {
        if (alive.current) return;
        trace('webview umuman javob bermadi');
        setStuck('webview');
        return;
      }
      trace('v0 ochilmadi, v1 sinaladi');
      setView(1);
    }, PAGE_WAIT);
    const b = setTimeout(() => {
      trace(`tayyor bo'lmadi v${view} ${lastError.current}`);
      setStuck(lastError.current || 'timeout');
    }, READY_WAIT);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [view, round, ready]);
  const heard = (step: string) => {
    trace(`v${view} ${step}`);
    opened.current = true;
    if (step.startsWith('xato')) lastError.current = step;
  };
  const over = useRef(false);
  const [summary, setSummary] = useState<Summary | null>(null);
  const finish = (a: number, b: number, sum?: Summary) => {
    setSummary(sum ?? null);
    over.current = true;
    setScore([a, b]);
  };
  const leave = () => {
    clearMatch(teams.mode);
    router.back();
  };
  // Android "orqaga" tugmasi o'yinni yopib yubormaydi: avval pauza ochiladi
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (over.current) return false;
      setPauseSignal((n) => n + 1);
      return true;
    });
    return () => sub.remove();
  }, []);
  const text = useMemo<Match3DText>(
    () => ({
      kickoff: t('kickoff'), half: t('half'), corner: t('corner'), throwIn: t('throwIn'), goalKick: t('goalKick'), freeKick: t('freeKick'), penalty: t('penalty'), offside: t('offside'),
      yellowCard: t('yellowCard'), redCard: t('redCard'), resumed: t('resumed'), sound: t('sound'), on: t('on'), off: t('off'), woodwork: t('woodwork'),
      keeperSave: t('keeperSave'), goal: t('goal'), replay: t('replay'), hint: t('goalsHint'), pause: t('pause'), resume: t('resume'), quit: t('quit'),
      shootout: t('shootout'), penAim: t('penAim'), penDive: t('penDive'),
      btnShoot: t('btnShoot'), btnPass: t('btnPass'), btnLob: t('btnLob'), btnTackle: t('btnTackle'), btnPress: t('btnPress'), btnSwitch: t('btnSwitch'), btnSkill: t('btnSkill'),
      shotsN: t('shotsN'), onTarget: t('onTarget'), possessionN: t('possessionN'), cornersN: t('cornersN'), foulsN: t('foulsN'), offsidesN: t('offsidesN'),
      subs: t('subs'), subsLeft: t('subsLeft'), help: t('help'), helpRun: t('helpRun'), helpAttack: t('helpAttack'), helpDefend: t('helpDefend'),
      helpSkill: t('helpSkill'), gotIt: t('gotIt'),
    }),
    [t],
  );
  return (
    <View style={s.root}>
      <StatusBar hidden />
      <Match3D
        key={`${view}-${round}`}
        dom={{
          scrollEnabled: false, mediaPlaybackRequiresUserAction: false, style: { flex: 1, backgroundColor: '#070b18' },
          overrideUri: PAGE_URL,
          useExpoDOMWebView: view === 0,
          injectedJavaScriptBeforeContentLoaded: PAGE_PROBE,
          injectedJavaScript: PAGE_PROBE,
          onMessage: (e) => {
            const m = JSON.parse(e.nativeEvent.data);
            if (m.type === 'als') heard(String(m.data));
          },
          onLoadStart: () => trace(`v${view} yuklash boshlandi`),
          onLoadEnd: () => trace(`v${view} yuklash tugadi`),
          onLayout: (e) => trace(`v${view} o'lcham ${Math.round(e.nativeEvent.layout.width)}x${Math.round(e.nativeEvent.layout.height)}`),
          onError: (e) => heard(`xato: ${e.nativeEvent.code} ${e.nativeEvent.description}`),
          onHttpError: (e) => heard(`xato: http ${e.nativeEvent.statusCode}`),
        }}
        home={teams.home}
        homeFormation={teams.homeFormation}
        away={teams.away}
        awayFormation={teams.awayFormation}
        teamName={teams.teamName}
        opponentName={teams.opponentName}
        text={text}
        saved={teams.state && encodeURIComponent(teams.state)}
        sound={teams.prefs.sound}
        bench={teams.bench}
        minutes={teams.prefs.minutes}
        level={teams.mode === 'training' ? 0 : teams.prefs.level}
        graphics={teams.prefs.graphics}
        padScale={teams.prefs.pad}
        sky={skyOf(teams.key)}
        cup={teams.mode === 'cup'}
        help={!teams.prefs.helpSeen}
        onHelpSeen={async () => {
          savePrefs({ helpSeen: true });
        }}
        pauseSignal={pauseSignal}
        onSave={async (state) => {
          if (!over.current) saveMatch({ ...teams, state });
        }}
        onSound={async (on) => {
          savePrefs({ sound: on });
        }}
        inset={{ left: inset.left, right: inset.right, top: inset.top }}
        onReady={async () => {
          trace(`v${view} tayyor`);
          setReady(true);
        }}
        onFail={async (reason) => {
          console.warn('[ALS 3D] WebGL ishga tushmadi, 2D ga qaytildi:', reason);
          onFail();
        }}
        onFinish={async (a, b, sum) => finish(a, b, sum)}
        onQuit={async () => {
          if (teams.mode === 'league' || teams.mode === 'cup') ask(t('quit'), t('quitLeague'), t('quit'), t('cancel'), () => finish(0, 3), true);
          else leave();
        }}
        onBuzz={async (kind) => {
          if (kind === 'goal') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          else if (kind === 'heavy') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
          else Haptics.selectionAsync().catch(() => {});
        }}
        onPerf={async (p: Perf) => {
          if (__DEV__) console.log('[ALS 3D]', JSON.stringify(p));
        }}
      />
      {!ready && (
        <View style={s.cover}>
          {view === 1 && !stuck && (
            <View style={s.probe}>
              <WebView
                source={PLAIN}
                originWhitelist={['*']}
                onMessage={(e) => {
                  alive.current = true;
                  trace(`oddiy sahifa ishladi ${e.nativeEvent.data}`);
                }}
              />
            </View>
          )}
          {stuck ? (
            <View style={s.stuck}>
              <Text style={s.modalTitle}>{t('errorTitle')}</Text>
              <Text style={[s.reward, s.stuckText]} numberOfLines={4}>{stuck === 'webview' ? t('webviewHelp') : stuck}</Text>
              {stuck === 'webview' && Platform.OS === 'android' && (
                <Button
                  title={t('webviewUpdate')}
                  onPress={() => {
                    Linking.openURL('market://details?id=com.google.android.webview').catch(() => {});
                  }}
                  style={s.modalBtn}
                />
              )}
              <Button
                title={t('retry')}
                onPress={() => {
                  setStuck(null);
                  setView(0);
                  setRound((n) => n + 1);
                }}
                style={s.modalBtn}
              />
              <Button title="2D" variant="ghost" onPress={onFail} style={s.modalBtn} />
              <Button title={t('backHome')} variant="ghost" onPress={() => router.back()} style={s.modalBtn} />
            </View>
          ) : (
            <Loading />
          )}
        </View>
      )}
      {score && <ResultView score={score} match={teams} summary={summary} />}
    </View>
  );
}

/** O'yin tugadi: hisob serverga yuboriladi va mukofot ko'rsatiladi. */
function ResultView({ score: [gf, ga], match, summary }: { score: [number, number]; match: SavedMatch; summary?: Summary | null }) {
  const { t } = useI18n();
  const [result, setResult] = useState<MatchReward | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const pens = summary?.pens ?? match.pens;
  const submit = useCallback(async () => {
    setSubmitError(null);
    if (match.mode === 'training') return void clearMatch(match.mode);
    try {
      // server qabul qilguncha hisob telefonda turadi; kalit bir xil, shuning uchun ikki marta yozilmaydi
      await saveMatch({ ...match, score: [gf, ga], state: null, pens });
      setResult(await api.submitMatch(gf, ga, match.mode, match.key, pens));
      clearMatch(match.mode);
    } catch (e) {
      if (e instanceof ApiError && e.status >= 400 && e.status < 500) clearMatch(match.mode);
      setSubmitError(t(errorKey(e)));
    }
  }, [gf, ga, pens, match, t]);
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return; // natija faqat bir marta yuboriladi
    sent.current = true;
    submit();
  }, [submit]);
  const goals = (team: 0 | 1) => summary?.log.filter((e) => e.team === team).map((e) => `${e.kind === 'goal' ? '⚽' : e.kind === 'red' ? '🟥' : '🟨'} ${e.name} ${e.min}'`) ?? [];
  const st = summary?.stats;
  const pos = st ? Math.round((100 * st[0].ball) / (st[0].ball + st[1].ball || 1)) : 0;
  const rows: [string, string | number, string | number][] = st
    ? [
        [t('shotsN'), st[0].shots, st[1].shots], [t('onTarget'), st[0].onTarget, st[1].onTarget], [t('possessionN'), `${pos}%`, `${100 - pos}%`],
        [t('cornersN'), st[0].corners, st[1].corners], [t('foulsN'), st[0].fouls, st[1].fouls], [t('offsidesN'), st[0].offsides, st[1].offsides],
      ]
    : [];
  const list = (team: 0 | 1) => (
    <View style={s.scorers}>
      <Text style={s.side} numberOfLines={1}>{team ? match.opponentName : match.teamName}</Text>
      {goals(team).slice(0, 7).map((x, i) => <Text key={i} style={s.scorer} numberOfLines={1}>{x}</Text>)}
    </View>
  );
  return (
    <View style={s.modal}>
      {st ? (
        <View style={s.report}>
          {list(0)}
          <View style={{ flex: 1.3, gap: 2 }}>
            {rows.map(([k, a, b]) => (
              <View key={k} style={s.statRow}>
                <Text style={s.statNum}>{a}</Text>
                <Text style={s.statName} numberOfLines={1}>{k}</Text>
                <Text style={s.statNum}>{b}</Text>
              </View>
            ))}
          </View>
          {list(1)}
        </View>
      ) : (
        <Text style={s.modalTitle}>{t('fullTime')}</Text>
      )}
      <Text style={s.final}>
        {gf} : {ga}
      </Text>
      <Text style={[s.outcome, { color: gf > ga ? C.accent : gf === ga ? C.gold : C.danger }]}>
        {gf > ga ? t('win') : gf === ga ? t('draw') : t('loss')}
      </Text>
      {match.mode === 'training' ? (
        <Text style={s.reward}>{t('trainingHint')}</Text>
      ) : result ? (
        <>
          <Text style={s.reward}>{t('reward', { n: result.dollars.toLocaleString('en-US'), g: result.diamonds, x: result.ap })}</Text>
          {result.points > 0 ? <Text style={s.points}>{t('points', { p: result.points })}</Text> : null}
          {result.pens ? <Text style={s.points}>{t('pensN', { a: result.pens[0], b: result.pens[1] })}</Text> : null}
          {match.mode === 'cup' && !result.champion ? <Text style={s.points}>{t(result.advanced ? 'cupThrough' : 'cupOut')}</Text> : null}
          {result.champion ? <Text style={s.champion}>{match.mode === 'cup' ? t('cupWon') : t('champion', { g: result.diamonds })}</Text> : null}
        </>
      ) : submitError ? (
        <>
          <Text style={[s.reward, { color: C.danger }]}>{submitError}</Text>
          <Button title={t('retry')} variant="ghost" onPress={submit} style={s.modalBtn} />
        </>
      ) : (
        <Text style={s.reward}>{t('submitting')}</Text>
      )}
      <Button title={t('backHome')} onPress={() => router.back()} style={s.modalBtn} />
    </View>
  );
}

function Match({ teams }: { teams: Teams }) {
  const { t } = useI18n();
  const { width, height } = useWindowDimensions();
  const gameRef = useRef<GameState>(createGame(teams.home, teams.homeFormation, teams.away, teams.awayFormation));
  const padRef = useRef<PadState>(emptyPad());
  const camRef = useRef<{ x: number; y: number } | null>(null);
  const dtRef = useRef(1 / 60);
  const [, setFrame] = useState(0);
  const [paused, setPaused] = useState(false);
  const [quitScore, setQuitScore] = useState<[number, number] | null>(null);
  const quit = () => {
    if (teams.mode === 'league' || teams.mode === 'cup') ask(t('quit'), t('quitLeague'), t('quit'), t('cancel'), () => setQuitScore([0, 3]), true);
    else router.back();
  };
  const [goal, setGoal] = useState<{ kind: number; scorer: string; mine: boolean } | null>(null);
  const [toast, setToast] = useState<string | null>(t('kickoff'));
  const pausedRef = useRef(false);
  pausedRef.current = paused;

  // butun ilova yotiq ekranda; bu yerda faqat qulf turganiga ishonch hosil qilamiz
  useEffect(() => {
    ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => {});
  }, []);

  // o'yin sikli
  useEffect(() => {
    let raf = 0;
    let last = Date.now();
    let toastTimer: ReturnType<typeof setTimeout> | undefined;
    const goalTimers: ReturnType<typeof setTimeout>[] = [];
    const showToast = (msg: string) => {
      setToast(msg);
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => setToast(null), 1600);
    };
    showToast(t('kickoff'));

    const loop = () => {
      const now = Date.now();
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      const g = gameRef.current;
      if (!pausedRef.current && !g.finished) {
        const pad = padRef.current;
        // ekran -> dvigatel: o'ngga = hujum (y kamayadi), pastga = x oshadi
        const input: Input = {
          jx: pad.sy,
          jy: -pad.sx,
          a: pad.a || pad.held.a,
          b: pad.b || pad.held.b,
          c: pad.c || pad.held.c,
        };
        pad.a = pad.b = pad.c = false;
        // fizikani kichik qadamlarda hisoblaymiz
        const n = Math.max(2, Math.ceil(dt / 0.0125));
        for (let i = 0; i < n; i++) step(g, dt / n, input);
        dtRef.current = dt;
        for (const ev of g.events.splice(0)) {
          if (ev.type === 'goal') {
            // avval to'pning to'rga tushishi ko'rinsin, keyin nishonlash
            goalTimers.push(
              setTimeout(() => setGoal({ kind: ev.celebration, scorer: ev.scorer, mine: ev.team === 0 }), 1100),
              setTimeout(() => setGoal(null), 4200),
            );
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          } else if (ev.type === 'half') showToast(t('half'));
          else if (ev.type === 'set') showToast(t(ev.kind));
          else if (ev.type === 'post') {
            showToast(t('woodwork'));
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
          } else if (ev.type === 'save') showToast(t('keeperSave'));
        }
        setFrame((f) => (f + 1) % 1000000);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(toastTimer);
      goalTimers.forEach(clearTimeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const g = gameRef.current;
  // teleko'rsatuv kamerasi: tribunadan qiya ko'rinish, to'pni silliq kuzatadi
  const viewW = Math.max(width, height);
  const viewH = Math.min(width, height);
  const c3 = useMemo(() => makeCam(viewW, viewH), [viewW, viewH]);
  const bounds = useMemo(() => camBounds(c3), [c3]);
  // kamera to'pdan biroz oldinga qaraydi; golda muallifni kuzatadi
  const hero = g.phase === 'goal' && g.phaseT > 0.7 && g.scorer != null ? g.players[g.scorer] : null;
  const lookY = clampN(g.ball.vy * 0.35, -5, 5);
  const bp = hero ? project(c3, hero.x, hero.y) : project(c3, g.ball.x, clampN(g.ball.y + lookY, 0, H));
  // tepada tribuna, pastda yaqin chiziq ekrandan chiqib ketmasin
  const yLo = bounds.minY + viewH / 2;
  const yHi = bounds.maxY - viewH / 2;
  const target = {
    x: clampN(bp.X, bounds.minX, bounds.maxX),
    y: yLo > yHi ? (yLo + yHi) / 2 : clampN(bp.Y - viewH * 0.05, yLo, yHi),
  };
  const cam = camRef.current ?? { ...target };
  cam.x += (target.x - cam.x) * (1 - Math.exp(-5.5 * dtRef.current));
  cam.y += (target.y - cam.y) * (1 - Math.exp(-4.5 * dtRef.current));
  camRef.current = cam;
  const camX = Math.round(cam.x * 2) / 2;
  const camY = Math.round(cam.y * 2) / 2;

  const hasBall = attackingButtons(g);
  const min = minuteOf(g);

  return (
    <View style={s.root}>
      <StadiumBackground c={c3} viewW={viewW} viewH={viewH} camX={camX} camY={camY} />
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <StadiumEntities g={g} c={c3} ox={viewW / 2 - camX} oy={viewH / 2 - camY} />
      </View>
      <MiniMap g={g} homeColor={C.home} awayColor={C.away} />

      <ControlPad
        padRef={padRef}
        labels={{
          a: hasBall ? t('btnShoot') : t('btnTackle'),
          b: hasBall ? t('btnPass') : t('btnPress'),
          c: hasBall ? t('btnLob') : t('btnSwitch'),
        }}
        hint={t('goalsHint')}
      />

      <SafeAreaView style={s.hudWrap} edges={['top', 'left', 'right']} pointerEvents="box-none">
        <View style={s.hud} pointerEvents="box-none">
          <Pressable onPress={() => setPaused(true)} hitSlop={10} style={s.pauseBtn}>
            <Text style={s.pauseText}>❚❚</Text>
          </Pressable>
          <View style={s.score} pointerEvents="none">
            <View style={[s.teamDot, { backgroundColor: C.home }]} />
            <Text style={s.teamName} numberOfLines={1}>
              {teams.teamName}
            </Text>
            <Text style={s.scoreText}>
              {g.score[0]} : {g.score[1]}
            </Text>
            <Text style={s.teamName} numberOfLines={1}>
              {teams.opponentName}
            </Text>
            <View style={[s.teamDot, { backgroundColor: C.away }]} />
            <Text style={s.clock}>{`${String(min).padStart(2, '0')}'`}</Text>
          </View>
        </View>
      </SafeAreaView>

      {toast && !goal && (
        <View style={[s.toastWrap, s.toastTop]} pointerEvents="none">
          <View style={s.toast}>
            <Text style={s.toastText}>{toast}</Text>
          </View>
        </View>
      )}
      {goal && (
        <View style={s.toastWrap} pointerEvents="none">
          <Celebration kind={goal.kind} scorer={goal.scorer} mine={goal.mine} kit={goal.mine ? 'home' : 'away'} />
        </View>
      )}

      {paused && !g.finished && (
        <View style={s.modal}>
          <Text style={s.modalTitle}>{t('pause')}</Text>
          <Button title={t('resume')} onPress={() => setPaused(false)} style={s.modalBtn} />
          <Button title={t('quit')} variant="danger" onPress={quit} style={s.modalBtn} />
        </View>
      )}

      {quitScore ? <ResultView score={quitScore} match={teams} /> : null}
      {g.finished && (
        <ResultView score={[g.score[0], g.score[1]]} match={teams} />
      )}
    </View>
  );
}

const clampN = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0b1120', overflow: 'hidden' },
  hudWrap: { position: 'absolute', top: 0, left: 0, right: 0 },
  hud: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, paddingTop: 6, gap: 8 },
  pauseBtn: {
    position: 'absolute',
    left: 12,
    top: 6,
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#0b1020cc',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pauseText: { color: C.text, fontWeight: '900' },
  score: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#0b1020cc',
    borderRadius: 12,
    paddingVertical: 5,
    paddingHorizontal: 10,
  },
  teamDot: { width: 10, height: 10, borderRadius: 5 },
  teamName: { color: C.textDim, fontSize: 11, fontWeight: '700', maxWidth: 110 },
  scoreText: { color: C.text, fontSize: 20, fontWeight: '900', marginHorizontal: 6 },
  clock: { color: C.accent, fontWeight: '900', fontSize: 15, marginLeft: 8 },
  toastWrap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  toastTop: { justifyContent: 'flex-start', paddingTop: 52 },
  toast: { backgroundColor: '#000000aa', paddingHorizontal: 16, paddingVertical: 6, borderRadius: 12 },
  toastText: { color: '#fff', fontSize: 17, fontWeight: '900' },
  probe: { position: 'absolute', width: 40, height: 40, left: 0, top: 0, opacity: 0.01 },
  stuck: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 48 },
  stuckText: { textAlign: 'center' },
  cover: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#070b18' },
  modal: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#0b1020ee',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 20,
  },
  modalTitle: { color: C.text, fontSize: 26, fontWeight: '900' },
  modalBtn: { minWidth: 260 },
  report: { flexDirection: 'row', gap: 16, alignSelf: 'stretch', paddingHorizontal: 24 },
  scorers: { flex: 1, gap: 2 },
  side: { color: C.text, fontWeight: '900', fontSize: 14 },
  scorer: { color: C.textDim, fontSize: 12 },
  statRow: { flexDirection: 'row', justifyContent: 'space-between' },
  statNum: { color: C.text, fontWeight: '900', fontSize: 13, width: 44, textAlign: 'center' },
  statName: { color: C.textDim, fontSize: 13, flex: 1, textAlign: 'center' },
  final: { color: C.text, fontSize: 38, fontWeight: '900' },
  outcome: { fontSize: 22, fontWeight: '900' },
  reward: { color: C.gold, fontSize: 16, fontWeight: '800' },
  points: { color: C.accent, fontSize: 15, fontWeight: '800' },
  champion: { color: C.gold, fontSize: 18, fontWeight: '900' },
});
