import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image as RNImage, PanResponder, Pressable, StyleSheet, Text, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { duckBgm, playJingle, playSfx, useSceneBgm } from '../services/audio';
import { SLIDE_START_MS, WALK_START_MS } from './gachaTimeline';
import { BRUSH, Button, SERIF, useReducedMotion } from '../components';
import { EVENT_GACHA_ART, EVENT_GACHA_STAGE_ART, GACHA_ART, GACHA_CART_ANCHORS, GACHA_CURTAIN, GACHA_DUST_SHEET, GACHA_SHEET, GACHA_STAGE_ART, type GachaArtPart } from '../data/gachaArt';
import { PET_CHARACTERS, getPetCharacter, isPetId, type PetCharacter } from '../petCatalog';
import { GachaShop } from './GachaShop';
import { FitToHeight } from './PagedBody';
import { GachaSummary } from './GachaSummary';
import { HomeStatusBar } from './HomeStatusBar';
import { WashiPressable } from './Washi';
import { SlicedArt } from './SlicedArt';
import { PREMIUM_TAG_ICON } from '../data/premiumTagArt';
import { EVENT_GACHA_PANEL_ART, GACHA_PANEL_ART, GACHA_UI_ART } from '../data/gachaUiArt';
import type { ShopProduct } from '../data/shop';
import { gachaOdds, type PullResult } from '../services/gacha';
import { carrierAt, dustFrameAt, placeBox } from './gachaCart';
import { AFTER_OPEN_MS, CONFETTI_COLORS, MAX_DIM, bloomAt, confettiAt, blossomsAt, burstAt, fallAt, lightTintAt, motesAt, seasonRateAt, canOpen, dimAt, dustAt, flashAt, gatherAt, curtainAt, INTRO_END_MS, glowAfterOpen, glowWhileLifting, HAPTIC_BEATS, landingShake, mobbyAfterOpen, phaseOf, pillarAt, popAt, resolveRelease, ROLL_MS, rumbleAt, seamGlow, SETTLED_AT_MS, settleAt, shimmerAt, silhouetteAt, sparklesAt, tempoAt } from './gachaTimeline';

const PULL_TO_DRAW = 64;
const MAX_PULL = 110;
const OPEN_TWEEN_MS = 260;
/** The pictures the screen draws with: the ordinary ones, or the event gacha's. */
const DEFAULT_GACHA_THEME = { art: GACHA_ART, stage: GACHA_STAGE_ART, panel: GACHA_PANEL_ART };
const EVENT_GACHA_THEME = { art: EVENT_GACHA_ART, stage: EVENT_GACHA_STAGE_ART, panel: EVENT_GACHA_PANEL_ART };
const GachaThemeContext = React.createContext(DEFAULT_GACHA_THEME);

/** The idle cord bobs down this far and back, once per BOB_MS. */
const BOB_PX = 14;

/** What the player can learn before drawing: the pool and its odds, and how 木札 work. */
function GachaDetail({ onClose, freePulls, premiumPulls, pool, how }: { onClose: () => void; freePulls: number; premiumPulls: number; pool: readonly PetCharacter[]; /** Set for the event gacha: how its 木札 are earned, in place of the ordinary text. */ how?: string }) {
  const theme = React.useContext(GachaThemeContext);
  const odds = gachaOdds(pool.map(pet => pet.id));
  const percent = odds.length ? Math.round(odds[0].rate * 1000) / 10 : 0;
  return <View accessibilityViewIsModal style={S.detailRoot}>
    <Pressable accessibilityRole="button" accessibilityLabel="閉じる" onPress={onClose} style={[StyleSheet.absoluteFillObject, { backgroundColor: '#000000AA' }]} />
    <View style={S.detailCard}>
      <SlicedArt art={theme.panel} corner={34} />
      <Text accessibilityRole="header" style={S.detailTitle}>ガチャの詳細</Text>
      <Text style={S.detailHead}>提供割合</Text>
      <Text style={S.detailBody}>全{odds.length}種のモビーが、すべて同じ確率（それぞれ {percent}％）で出ます。持っているモビーも、また出ます。</Text>
      <View style={S.detailGrid}>
        {pool.map(pet => <RNImage key={pet.id} accessible accessibilityLabel={pet.name} source={pet.image} resizeMode="contain" style={S.detailPet} />)}
      </View>
      <Text style={S.detailHead}>木札について</Text>
      {how ? <Text style={S.detailBody}>{how}</Text> : <Text style={S.detailBody}>・木札1枚で、1回引けます。10回は、木札10枚を使って続けて引きます。{'\n'}・新しい巡礼を初めて結願すると、木札が1枚もらえます。{'\n'}・購入した木札は「プレミアム木札」です。木札とは別に数え、引くたびに、どちらを使うか選べます。{'\n'}・同じモビーが出たときは、小さなモビーとしてそばに来ます。</Text>}
      <Text style={S.detailNote}>{how ? `いまの木札：${freePulls}枚` : `いまの木札：${freePulls}枚 ／ プレミアム木札：${premiumPulls}枚`}</Text>
      <Button title="とじる" secondary onPress={onClose} style={S.wide} />
    </View>
  </View>;
}

/** Three chevrons that keep moving in one direction, to show which way to pull. */
function MotionArrow({ direction, size = 44 }: { direction: 'up' | 'down'; size?: number }) {
  const t = useRef(new Animated.Value(0)).current;
  const [reduced, setReduced] = useState(false);
  useEffect(() => { void AccessibilityInfo.isReduceMotionEnabled().then(setReduced).catch(() => {}); const s = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced); return () => s.remove(); }, []);
  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(Animated.timing(t, { toValue: 1, duration: 1100, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [t, reduced]);
  const sign = direction === 'down' ? 1 : -1;
  if (reduced) return <View pointerEvents="none" accessible={false} style={{ alignItems: 'center', height: size * 2.2, justifyContent: 'center' }}>
    <RNImage accessible={false} source={GACHA_STAGE_ART.guideArrow} resizeMode="contain" style={{ width: size * 2, height: size * 2, transform: [{ rotate: direction === 'down' ? '0deg' : '180deg' }] }} />
  </View>;
  return <View pointerEvents="none" accessible={false} style={{ alignItems: 'center', height: size * 2.2, justifyContent: 'center' }}>
    {[0, 1, 2].map(index => {
      const phase = Animated.modulo(Animated.add(t, index / 3), 1);
      return <Animated.View key={index} style={{ position: 'absolute', opacity: phase.interpolate({ inputRange: [0, .25, .75, 1], outputRange: [0, 1, 1, 0] }), transform: [{ translateY: phase.interpolate({ inputRange: [0, 1], outputRange: [-sign * size * .8, sign * size * .8] }) }] }}>
        <RNImage accessible={false} source={GACHA_STAGE_ART.guideArrow} resizeMode="contain" style={{ width: size * 2, height: size * 2, transform: [{ rotate: direction === 'down' ? '0deg' : '180deg' }] }} />
      </Animated.View>;
    })}
  </View>;
}
const BOB_MS = 1700;

type Props = {
  /** Ordinary 木札 the player can still use (earned by walking). */
  freePulls: number;
  /** Premium 木札 (bought), spent on the server. */
  premiumPulls?: number;

  /** Results already drawn and waiting to be shown (persisted by the caller). */
  unrevealed: readonly PullResult[];
  haptics: boolean;
  /** Draw one free pull. The new result arrives through `unrevealed`. */
  /** 交換券 held, shown beside the 木札 count like on the home screen. */
  passes?: number;
  /** Tickets owed back after a refund, shown in the shop. */
  refundDebt?: number;
  /** Draw `count` pulls. May answer later; `false` means nothing was drawn and no 木札 was spent. */
  onDraw: (count: number, source: 'normal' | 'premium') => void | Promise<boolean>;
  /** The app's bottom navigation, shown while the player is choosing how to draw and hidden once the cord is up. */
  nav?: React.ReactNode;
  /** Every waiting result has been shown. */
  onFinished: () => void;
  onClose: () => void;
  /** Show the shop tab. Leave off in builds where purchases are not offered. */
  showShop?: boolean;
  /** Start a purchase from the shop tab; without it the shop's buttons are inactive. */
  onBuy?: (product: ShopProduct) => void;
  /** Restore purchases (shown in the shop). */
  onRestore?: () => void | Promise<void>;
  /** The App Store's own price text for the shop's products. */
  priceLabels?: Partial<Record<'pull1' | 'pull5' | 'plus', string>>;
  /** The plus plan is running (the shop shows it as active instead of offering it). */
  plusActive?: boolean;
  /** The free weekly miniature pass shown in the shop under the plan. */
  weeklyPass?: { available: boolean; onClaim: () => void };
  /** What to do to earn the next pull, shown when there is nothing to pull. */
  nextHint?: string;
  /** The Mobby standing by in the middle of the screen while there is no 木札 to pull with. */
  companion?: PetCharacter;
  /** First-run guide: the screen cannot be closed before the pull is made. */
  guided?: boolean;
  /** Open on the shop tab (the + beside the 木札 or the pass on the home screen). */
  startOnShop?: boolean;
  /** Button for the event gacha, shown in the free corner while choosing how to draw. */
  eventButton?: React.ReactNode;
  /** The Mobbies this gacha can give (the odds list). The ordinary roster when left out. */
  pool?: readonly PetCharacter[];
  /** The event gacha: how the 木札 are earned, shown in the details. */
  howToEarn?: string;
  /** The event gacha: its own stage, curtains, box, rope, light and panel. */
  eventTheme?: boolean;
};

/** Render supplied artwork without stretching its canvas. */
function Part({ part, style, tint }: { part: GachaArtPart; style: StyleProp<ViewStyle>; tint?: string }) {
  const { art } = React.useContext(GachaThemeContext);
  // The core Image, not expo-image: on a device expo-image drew nothing for the glow layers and the Mobby here.
  // The picture sits in a view that carries the position and size, and fills it: a core Image told only to stretch (absoluteFill) was drawn at its own pixel size.
  return <View pointerEvents="none" style={style}><RNImage accessible={false} source={art[part]} resizeMode={part === 'stage' ? 'cover' : 'contain'} style={tint ? { width: '100%', height: '100%', tintColor: tint } : { width: '100%', height: '100%' }} /></View>;
}

export function GachaScreen({ priceLabels, freePulls: normalPulls, premiumPulls = 0, passes = 0, refundDebt = 0, unrevealed, haptics, onDraw, nav, onFinished, onClose, showShop = false, onBuy, onRestore, plusActive = false, weeklyPass, nextHint, companion, guided = false, startOnShop = false, eventButton, pool = PET_CHARACTERS, howToEarn, eventTheme = false }: Props) {
  const theme = eventTheme ? EVENT_GACHA_THEME : DEFAULT_GACHA_THEME;
  useSceneBgm('bgm_gacha', true, 20);
  const [tab, setTab] = useState<'draw' | 'shop'>(startOnShop && showShop ? 'shop' : 'draw');
  // The lobby is where the player picks how many to draw; the cord only works once a draw has been chosen. The first-run guide goes straight to the cord.
  const [stage, setStage] = useState<'lobby' | 'rope'>(guided ? 'rope' : 'lobby');
  const [batch, setBatch] = useState(1);
  // Which 木札 the next draw spends. With no premium 木札 the ordinary ones are used without asking; with none of the ordinary ones, the premium ones.
  const [chosenSource, setChosenSource] = useState<'normal' | 'premium'>('normal');
  const source: 'normal' | 'premium' = chosenSource === 'premium' && premiumPulls > 0 ? 'premium' : normalPulls > 0 ? 'normal' : premiumPulls > 0 ? 'premium' : 'normal';
  /** What the chosen kind of 木札 has left; everything below that gates a draw uses this. */
  const freePulls = source === 'premium' ? premiumPulls : normalPulls;
  const [detailOpen, setDetailOpen] = useState(false);
  const [navH, setNavH] = useState(72);
  const ropeReady = stage === 'rope';
  // The scene fills the screen edge to edge, but the title, tabs and buttons keep clear of the notch and the home indicator.
  const insets = useSafeAreaInsets();
  const [{ width, height }, setSize] = useState({ width: 0, height: 0 });
  const measureScene = useCallback(({ nativeEvent: { layout } }: LayoutChangeEvent) => {
    setSize(previous => previous.width === layout.width && previous.height === layout.height ? previous : { width: layout.width, height: layout.height });
  }, []);
  // The OS "reduce motion" setting skips the whole show. In development it is ignored so the show can be checked on a machine that has it on.
  const reduced = useReducedMotion() && !__DEV__;
  // Use the measured modal space, reserving room for the title, lifted panel and result controls.
  const boxW = Math.round(Math.max(0, Math.min(190, width * .41, (height - 330) / (1280 / 880 * 1.9))));
  const boxH = Math.round(boxW * 1280 / 880);
  // The front board is the whole front of the box, and the whole board slides up.
  const boardW = boxW;
  const boardH = boxH;
  const boardLeft = 0;
  const boardTop = 0;
  const lift = boxH * .9;
  const centerY = Math.round(130 + boxH * 1.4);
  const boxLeft = Math.round(width / 2 - boxW / 2);
  const boxTop = Math.round(centerY - boxH / 2);
  // The large Mobby fills the space between the title and the result panel.
  const bigSize = Math.max(0, Math.round(Math.min(width * .92, height - 300)));
  const bigTop = Math.round(76 + Math.max(0, height - 76 - 220 - bigSize) / 2);

  const [index, setIndex] = useState(0);
  /** After the last Mobby of a multi-pull: the whole result on one sheet. */
  const [summary, setSummary] = useState<PullResult[] | null>(null);
  const [playing, setPlaying] = useState(guided && unrevealed.length > 0);
  const [ms, setMs] = useState(0);
  /** How far the front board has been lifted, 0..1. */
  const [open, setOpen] = useState(0);
  const [opened, setOpened] = useState(false);
  const [openedFor, setOpenedFor] = useState(0);
  const [pull, setPull] = useState(0);
  /** The revealed Mobby is shown large (tap to toggle), and how far that has grown, 0..1. */
  const [zoomed, setZoomed] = useState(false);
  /** Height of the bottom panel while there is nothing to pull with; the waiting Mobby stands in the space above it. */
  const [panelH, setPanelH] = useState(260);
  // Between the end of the rope and the top of the bottom panel, so the Mobby touches neither.
  const waitingFrom = Math.min(300, height * .48) + BOB_PX + 12;
  // Panels stand above the navigation bar while it is shown.
  const navShown = !!nav && !ropeReady;
  // The same bottom margin the home screen gives its bar, so the bar does not jump when the gacha opens.
  const navInset = Math.max(0, insets.bottom - 26);
  const lobbyBottom = navShown ? navH + navInset + 6 : 12 + insets.bottom;
  const waitingTo = height - panelH - lobbyBottom - 8;
  // The rope can be dragged down to just above the bottom panel.
  const maxPull = Math.max(MAX_PULL, Math.round(waitingTo - Math.min(300, height * .48)));
  const waitingSize = Math.round(Math.min(width * .6, waitingTo - waitingFrom));
  const waitingTop = Math.round(waitingFrom + (waitingTo - waitingFrom - waitingSize) / 2);
  const [zoomT, setZoomT] = useState(0);
  const zoomRef = useRef(0);
  /** The name and the 終わる button wait until the Mobby has been shown large. */
  const [panelReady, setPanelReady] = useState(false);
  const autoZoomed = useRef(false);
  const [bob, setBob] = useState(0);
  /** A free-running clock (ms) for motion that does not follow the opening's own timeline, such as the trembling. */
  const [clock, setClock] = useState(0);
  /** Scene time: the same clock, but its speed follows the opening's tempo (see tempoAt). Drives everything that moves by itself. */
  const [fx, setFx] = useState(0);
  /** Where the year is: 0 spring, 1 summer, 2 autumn, 3 winter. It stays at spring until the burst, then a whole year passes. */
  const [season, setSeason] = useState(0);
  const startedAt = useRef<number | null>(null);
  const openedAt = useRef<number | null>(null);
  const drawRequested = useRef(false);
  /** After a pull the rope slides back up and out of sight; it comes back with the next lobby. */
  const ropeShift = useRef(new Animated.Value(0)).current;
  const [ropeGone, setRopeGone] = useState(false);
  const [retracting, setRetracting] = useState(false);
  /** From the second Mobby of a batch on, the box is already in place and the show starts at the board. */
  const skipIntro = useRef(false);
  /** The player skipped this Mobby's show; the running timers must not play it again. */
  const skipped = useRef(false);
  const lastPhase = useRef<string>('');
  const dragStart = useRef(0);
  const openRef = useRef(0);
  const tween = useRef<number>(0);

  const result = unrevealed[index];
  const phase = phaseOf(ms, opened ? openedFor : null);
  const done = playing && phase === 'revealed';
  const audioPhase = useRef('');
  const walkAudio = useRef(false);
  const unloadAudio = useRef(false);
  useEffect(() => {
    if (!playing) { audioPhase.current = ''; walkAudio.current = false; unloadAudio.current = false; return; }
    if (audioPhase.current === phase) return;
    audioPhase.current = phase;
    if (phase === 'curtain') { walkAudio.current = false; unloadAudio.current = false; playSfx('sfx_curtain'); }
    if (phase === 'settle') playSfx('sfx_box_settle');
    if (phase === 'charge') { duckBgm(10000); playSfx('sfx_gacha_charge'); }
    if (phase === 'hold') playSfx('sfx_gacha_burst');
    if (phase === 'revealed') playJingle('jingle_gacha_reveal');
  }, [playing, phase, index]);
  useEffect(() => {
    if (!playing || skipped.current) return;
    if (ms >= WALK_START_MS && ms < SLIDE_START_MS && !walkAudio.current) { walkAudio.current = true; playSfx('sfx_roll_walk'); }
    if (ms >= SLIDE_START_MS && ms < ROLL_MS && !unloadAudio.current) { unloadAudio.current = true; playSfx('sfx_unload'); }
  }, [playing, ms]);

  const resetScene = useCallback(() => {
    cancelAnimationFrame(tween.current);
    skipped.current = false;
    startedAt.current = null;
    openedAt.current = null;
    lastPhase.current = '';
    openRef.current = 0;
    setMs(0);
    setOpen(0);
    setOpened(false);
    setOpenedFor(0);
    setZoomed(false);
    zoomRef.current = 0;
    setZoomT(0);
    autoZoomed.current = false;
    setPanelReady(false);
  }, []);

  // A pull the player just asked for arrives as a waiting result; start showing it.
  useEffect(() => {
    if (!playing && drawRequested.current && unrevealed.length > 0) {
      drawRequested.current = false;
      setIndex(0);
      resetScene();
      setPlaying(true);
    }
  }, [playing, unrevealed.length, resetScene]);

  // The box rolls in and settles by itself.
  useEffect(() => {
    if (!playing || !result) return;
    if (reduced || skipIntro.current) { skipIntro.current = false; setMs(INTRO_END_MS); return; }
    let frame = 0;
    const tick = (now: number) => {
      if (skipped.current) return;
      if (startedAt.current === null) startedAt.current = now;
      const elapsed = Math.min(INTRO_END_MS, now - startedAt.current);
      setMs(elapsed);
      if (elapsed < INTRO_END_MS) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, result, index, reduced]);

  // Once the board is fully up, the light holds and fades.
  useEffect(() => {
    if (!opened) return;
    if (reduced) { setOpenedFor(AFTER_OPEN_MS); return; }
    let frame = 0;
    if (skipped.current) { setOpenedFor(AFTER_OPEN_MS); return; }
    const tick = (now: number) => {
      if (skipped.current) return;
      if (openedAt.current === null) openedAt.current = now;
      const elapsed = Math.min(AFTER_OPEN_MS, now - openedAt.current);
      setOpenedFor(elapsed);
      if (elapsed < AFTER_OPEN_MS) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [opened, reduced]);

  // While waiting, the cord bobs up and down to invite a pull. It stops once the player takes hold of it.
  const idle = !playing && tab === 'draw' && freePulls > 0 && pull === 0;
  useEffect(() => {
    if (!idle || reduced) { setBob(0); return; }
    let frame = 0;
    let begun: number | null = null;
    const tick = (now: number) => {
      if (begun === null) begun = now;
      setBob(BOB_PX * (1 - Math.cos(((now - begun) / BOB_MS) * 2 * Math.PI)) / 2);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [idle, reduced]);

  // A small touch when the box lands and when the board comes up.
  useEffect(() => {
    if (!haptics || !playing || phase === lastPhase.current) return;
    lastPhase.current = phase;
    if (phase === 'settle') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    if (phase === 'revealed') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }, [haptics, playing, phase]);

  useEffect(() => {
    if (!playing || reduced) return;
    let frame = 0;
    let begun: number | null = null;
    let last = 0;
    let scene = 0;
    let seasons = 0;
    const tick = (now: number) => {
      if (begun === null) { begun = now; last = now; }
      // Scene time runs at the tempo of the moment: slow while waiting, faster and faster, near still before the burst.
      const openedForNow = openedAt.current === null ? null : Math.min(AFTER_OPEN_MS, now - openedAt.current);
      scene += Math.min(100, now - last) * tempoAt(openedForNow, openRef.current);
      seasons += Math.min(100, now - last) * seasonRateAt(openedForNow);
      last = now;
      setClock(now - begun);
      setFx(scene);
      setSeason(seasons);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, reduced, index]);

  // The large view grows and shrinks smoothly toward where the last tap left it.
  useEffect(() => {
    if (reduced) { zoomRef.current = zoomed ? 1 : 0; setZoomT(zoomRef.current); return; }
    let frame = 0;
    let last: number | null = null;
    const tick = (now: number) => {
      const dt = last === null ? 0 : now - last;
      last = now;
      zoomRef.current = zoomed ? Math.min(1, zoomRef.current + dt / 420) : Math.max(0, zoomRef.current - dt / 260);
      setZoomT(zoomRef.current);
      if (zoomRef.current !== (zoomed ? 1 : 0)) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [zoomed, reduced]);

  // Once the board is up, the phone beats along with the light: a tap per heartbeat, then a heavy one at the burst.
  useEffect(() => {
    if (!opened || !haptics) return;
    const styles = { light: Haptics.ImpactFeedbackStyle.Light, medium: Haptics.ImpactFeedbackStyle.Medium, heavy: Haptics.ImpactFeedbackStyle.Heavy };
    const timers = HAPTIC_BEATS.map(beat => setTimeout(() => { void Haptics.impactAsync(styles[beat.strength]).catch(() => {}); }, beat.at));
    return () => timers.forEach(clearTimeout);
  }, [opened, haptics]);

  /** Move the board to `to` over a short time, then act on where it ended up. */
  const settleBoard = useCallback((to: 0 | 1) => {
    cancelAnimationFrame(tween.current);
    const from = openRef.current;
    let begun: number | null = null;
    const step = (now: number) => {
      if (begun === null) begun = now;
      const t = Math.min(1, (now - begun) / OPEN_TWEEN_MS);
      const value = from + (to - from) * t;
      openRef.current = value;
      setOpen(value);
      if (t < 1) tween.current = requestAnimationFrame(step);
      else if (to === 1) setOpened(true);
    };
    tween.current = requestAnimationFrame(step);
  }, []);

  const boardEnabled = playing && !opened && canOpen(ms);
  const boardPan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => boardEnabled,
    onMoveShouldSetPanResponder: () => boardEnabled,
    // Once the board is in hand nothing else may take the drag away.
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => { cancelAnimationFrame(tween.current); dragStart.current = openRef.current; },
    onPanResponderMove: (_, gesture) => {
      const value = Math.max(0, Math.min(1, dragStart.current - gesture.dy / lift));
      playSfx('sfx_rope_pull', { rate: .7 + value * .8, debounceMs: 180, gain: .4 });
      openRef.current = value;
      setOpen(value);
    },
    onPanResponderRelease: () => { playSfx(resolveRelease(openRef.current) === 'open' ? 'sfx_rope_catch' : 'sfx_rope_cancel'); settleBoard(resolveRelease(openRef.current) === 'open' ? 1 : 0); },
    onPanResponderTerminate: () => settleBoard(0),
  }), [boardEnabled, lift, settleBoard]);

  const requestDraw = useCallback(() => {
    if (playing || freePulls < batch || drawRequested.current) return;
    drawRequested.current = true;
    playSfx('sfx_ticket_use');
    const drawn = onDraw(batch, source);
    if (drawn && typeof drawn.then === 'function') void drawn.then(done => { if (done === false) { drawRequested.current = false; ropeShift.setValue(0); setRopeGone(false); setStage('lobby'); } });
  }, [playing, freePulls, batch, onDraw, source]);

  const ropePan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => !playing && freePulls > 0 && ropeReady && !drawRequested.current,
    onMoveShouldSetPanResponder: () => !playing && freePulls > 0 && ropeReady && !drawRequested.current,
    onPanResponderMove: (_, gesture) => { playSfx('sfx_rope_pull', { rate: .7 + Math.min(1, gesture.dy / PULL_TO_DRAW), debounceMs: 180, gain: .4 }); setPull(Math.max(0, Math.min(maxPull, gesture.dy))); },
    onPanResponderRelease: (_, gesture) => { playSfx(gesture.dy >= PULL_TO_DRAW ? 'sfx_rope_catch' : 'sfx_rope_cancel'); if (gesture.dy < PULL_TO_DRAW) { setPull(0); return; } requestDraw(); if (drawRequested.current) { const drop = Math.min(maxPull, gesture.dy); setRetracting(true); Animated.timing(ropeShift, { toValue: -(Math.min(300, height * .48) + maxPull + drop), duration: 420, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(() => { setRopeGone(true); setRetracting(false); setPull(0); }); } else setPull(0); },
    onPanResponderTerminate: () => setPull(0),
  }), [playing, freePulls, ropeReady, requestDraw, maxPull, height, ropeShift]);

  const next = () => {
    playSfx('sfx_card_flip');
    if (index + 1 < unrevealed.length) {
      skipIntro.current = true;
      setIndex(index + 1);
      resetScene();
      setMs(INTRO_END_MS);
      return;
    }
    if (unrevealed.length > 1 && !guided && !summary) { setSummary(unrevealed.slice()); return; }
    finish();
  };
  const finish = () => {
    setSummary(null);
    ropeShift.setValue(0);
    setRopeGone(false);
    setPlaying(false);
    setIndex(0);
    resetScene();
    if (!guided) setStage('lobby');
    onFinished();
  };

  const skip = () => { skipped.current = true; cancelAnimationFrame(tween.current); openRef.current = 1; setMs(INTRO_END_MS); setOpen(1); setOpened(true); setOpenedFor(AFTER_OPEN_MS); };

  // The carrier's sheet pixels, scaled so the box on the cart is the box on the floor. The cell is placed so the box slides to the spot where it is opened.
  const cart = GACHA_CART_ANCHORS;
  const sc = boxW / cart.box.width;
  const stopLeft = width / 2 - cart.slideEnd.x * sc;
  const cellTop = boxTop + boxH - cart.slideEnd.y * sc;
  const car = playing && width ? carrierAt(ms, cart, -(stopLeft / sc + 480), (width - 30 * sc - stopLeft) / sc) : null;
  const place = car ? placeBox({ x: stopLeft + car.box.x * sc, y: cellTop + car.box.y * sc }, car.box.angle, boxW, boxH) : { left: boxLeft, top: boxTop, rotate: 0 };
  const dustFrame = playing ? dustFrameAt(ms - ROLL_MS) : null;
  const curtainOpen = playing ? curtainAt(ms) : 0;
  const curtainHalf = width / 2 + 30;
  const settle = settleAt(ms);
  const glow = opened ? glowAfterOpen(openedFor) : glowWhileLifting(open);
  const showMobby = opened ? mobbyAfterOpen(openedFor) : 0;
  const pet = result && isPetId(result.petId) ? getPetCharacter(result.petId) : null;
  const remaining = unrevealed.length;
  // The large view is open to a tap as soon as the Mobby has mostly appeared, without waiting for the light to finish.
  const canZoom = playing && !!pet && opened && (done || showMobby > .6);
  // The Mobby comes forward by itself the moment it has appeared; only after that do the name and button show.
  useEffect(() => {
    if (canZoom && !autoZoomed.current) { autoZoomed.current = true; setZoomed(true); }
  }, [canZoom]);
  useEffect(() => {
    // Also once revealed, whatever the zoom: a tap that reversed the zoom early must not hide the finish button for good.
    if ((zoomT >= .95 || done) && !panelReady) setPanelReady(true);
  }, [zoomT, panelReady, done]);
  // Once the box has landed the room already dims a little, so the waiting light shows.
  const dim = playing ? Math.max(dimAt(open, opened ? openedFor : null), opened ? 0 : MAX_DIM * .4 * Math.min(1, Math.max(0, (clock - SETTLED_AT_MS) / 800))) : 0;
  const bloom = playing ? bloomAt(opened ? openedFor : null, open) : 0;
  const flash = opened ? flashAt(openedFor) : 0;
  const burst = opened ? burstAt(openedFor) : { scale: 0, opacity: 0 };
  const rumble = rumbleAt(open, opened, fx, opened ? openedFor : 0);
  const gather = opened ? gatherAt(openedFor) : [];
  const pillar = opened ? pillarAt(openedFor) : { height: 0, opacity: 0 };
  const dust = opened ? dustAt(openedFor) : [];
  const seam = playing && !opened ? seamGlow(ms, fx) : 0;
  const sparkles = opened ? sparklesAt(openedFor) : [];
  const shake = playing ? landingShake(ms) : 0;
  const white = opened ? silhouetteAt(openedFor) : 0;
  const pop = opened ? popAt(openedFor) : .62;
  // The light never sits still: it wavers like a candle and gold flecks lift off the box, on scene time, touched or not.
  const shimmer = shimmerAt(fx);
  const openedForNow = opened ? openedFor : null;
  const motes = playing ? motesAt(fx, Math.max(glow, seam * 2, opened ? .16 * showMobby : 0)) : [];
  const tint = lightTintAt(openedForNow, season);
  const tintCss = `rgb(${tint[0]}, ${tint[1]}, ${tint[2]})`;
  const cx = boxLeft + boxW / 2;
  const confetti = playing && width && height && opened && openedFor < AFTER_OPEN_MS ? confettiAt(openedFor, { x: (boxLeft + boxW / 2) / width, y: (boxTop + boxH / 2) / height }) : [];
  const blossoms = playing && width && height && opened && openedFor < AFTER_OPEN_MS ? blossomsAt(openedFor, { x: (boxLeft + boxW / 2) / width, y: (boxTop + boxH / 2) / height }) : [];
  const fall = playing && width && height ? fallAt(fx, season, seasonRateAt(openedForNow) / Math.max(.3, tempoAt(openedForNow, open))) : [];
  const cy = boxTop + boxH / 2;
  const ropeLength = Math.min(300, height * .48);
  const shopOpen = showShop && !playing && tab === 'shop';
  return <GachaThemeContext.Provider value={theme}><View style={S.page} onLayout={measureScene}>
    <Part part="stage" style={StyleSheet.absoluteFillObject} />

    {playing && <View pointerEvents="box-none" style={[StyleSheet.absoluteFillObject, { transform: [{ translateX: shake }] }]}>
      {/* The room goes dark so the light has something to shine against. */}
      <View pointerEvents="none" style={[StyleSheet.absoluteFillObject, { backgroundColor: '#05030A', opacity: dim }]} />

      {/* Backlight: rays burst out and a halo swells behind the box. Added to the scene, not laid over it. */}
      <View pointerEvents="none" style={[StyleSheet.absoluteFillObject, S.additive]}>
        <Part part="glowCore" tint={tintCss} style={[S.abs, { width: boxW * 3.4, height: boxW * 3.4, left: cx - boxW * 1.7, top: cy - boxW * 1.7, opacity: Math.min(1, glow * .5 * shimmer) * Math.min(1, bloom), transform: [{ scale: (.85 + .3 * bloom) * shimmer }] }]} />
        <Part part="glowRays" tint={tintCss} style={[S.abs, { width: boxW * 5, height: boxW * 5, left: cx - boxW * 2.5, top: cy - boxW * 2.5, opacity: glow * .2 * shimmer, transform: [{ rotate: `${fx * .012 + open * 40}deg` }, { scale: (.7 + .25 * bloom) * shimmer }] }]} />
        {motes.map((mote, i) => <Part key={`o${i}`} part="glowCore" tint="rgb(255, 228, 164)" style={[S.abs, { width: boxW * mote.size * 1.6, height: boxW * mote.size * 1.6, left: cx + mote.x * boxW - boxW * mote.size * .8, top: cy + mote.y * boxW - boxW * mote.size * .8, opacity: mote.opacity }]} />)}
        <Part part="glowRays" tint={tintCss} style={[S.abs, { width: boxW * 5, height: boxW * 5, left: cx - boxW * 2.5, top: cy - boxW * 2.5, opacity: burst.opacity * .35, transform: [{ rotate: `${-(openedFor) * .02 + 20}deg` }, { scale: burst.scale }] }]} />
      </View>

      <View pointerEvents="none" style={[StyleSheet.absoluteFillObject, S.additive]}>
        {pillar.opacity > 0 && <Part part="glowCore" tint={tintCss} style={[S.abs, { width: boxW * .4, height: (cy + 60) * 1.6 * pillar.height, left: cx - boxW * .2, top: cy - (cy + 60) * 1.6 * pillar.height + boxW * .35, opacity: pillar.opacity * .5 }]} />}
      </View>

      {car?.sheet && <Part part="shadow" style={[S.abs, { width: 330 * sc, height: 330 * sc * 300 / 1024, left: stopLeft + car.bedX * sc - 165 * sc, top: cellTop + cart.groundLine * sc - 330 * sc * 300 / 1024 * .5, opacity: .7 * (1 - dim * .5) }]} />}
      <Part part="shadow" style={[S.abs, { width: boxW * 1.3, height: boxW * 1.3 * 300 / 1024, left: boxLeft - boxW * .15, top: boxTop + boxH * .94 - boxW * .19, opacity: .85 * (1 - dim * .5) * Math.min(1, Math.max(0, (ms - ROLL_MS) / 150 + (car?.landed ? .2 : 0))) }]} />

      {/* The carrier Mobby pulls the cart in, tips the box onto the floor and leaves. */}
      {car?.sheet && <View pointerEvents="none" style={[S.abs, { left: stopLeft + car.dx * sc, top: cellTop, width: cart.cell.width * sc, height: cart.cell.height * sc, overflow: 'hidden' }]}>
        <RNImage accessible={false} source={car.sheet === 'walk' ? theme.stage.carrierWalk : theme.stage.carrierUnload} resizeMode="stretch" style={{ position: 'absolute', width: GACHA_SHEET.width * sc, height: GACHA_SHEET.height * sc, left: -(car.frame % 4) * GACHA_SHEET.cellStep.x * sc, top: -Math.floor(car.frame / 4) * GACHA_SHEET.cellStep.y * sc }} />
      </View>}

      {/* The box: body, the opening with its light, the Mobby, and the front board. */}
      <View pointerEvents="box-none" style={[S.abs, { width: boxW, height: boxH, left: place.left, top: place.top, transform: [{ translateX: rumble.x }, { translateY: rumble.y }, { rotate: `${place.rotate}deg` }, { scale: settle }] }]}>
        <Part part="body" style={StyleSheet.absoluteFillObject} />
        <View pointerEvents="none" style={[StyleSheet.absoluteFillObject, S.additive]}>
          <Part part="glowCore" tint={tintCss} style={[S.abs, { width: boxW * 1.5, height: boxW * 1.5, left: -boxW * .25, top: boxH / 2 - boxW * .75, opacity: Math.min(1, Math.max(glow * .85, white * .8) + seam * .7), transform: [{ scale: .9 + .2 * bloom }] }]} />
        </View>
        {pet && <>
          <RNImage accessible={false} source={pet.image} resizeMode="contain" style={[S.mobby, { width: boxW * .78, height: boxW * .78, left: boxW * .11, top: boxH / 2 - boxW * .39 - (1 - showMobby) * 10, opacity: showMobby, transform: [{ scale: pop }] }]} />
          <RNImage accessible={false} source={pet.image} resizeMode="contain" style={[S.mobby, { width: boxW * .78, height: boxW * .78, left: boxW * .11, top: boxH / 2 - boxW * .39 - white * boxW * .1, opacity: white, transform: [{ scale: .8 + .2 * white }] }, { tintColor: '#FFFFFF' }]} />
        </>}
        {/* The whole front board: lifted by hand. */}
        <View {...boardPan.panHandlers} accessible={boardEnabled} accessibilityRole="button" accessibilityLabel="箱の前の板を上へ引き上げる" accessibilityActions={[{ name: 'activate' }]} onAccessibilityAction={() => settleBoard(1)} style={[S.abs, { left: boardLeft, top: boardTop, width: boardW, height: boardH, transform: [{ translateY: -lift * open }] }]}>
          <Part part="front" style={StyleSheet.absoluteFillObject} />
        </View>
      </View>

      {dustFrame !== null && <View pointerEvents="none" style={[S.abs, { left: width / 2 - boxW * .85, top: boxTop + boxH - boxW * 1.2, width: boxW * 1.7, height: boxW * 1.7, overflow: 'hidden', opacity: .9 }]}>
        <RNImage accessible={false} source={theme.stage.dust} resizeMode="stretch" style={{ position: 'absolute', width: GACHA_DUST_SHEET.width * boxW * 1.7 / GACHA_DUST_SHEET.cell, height: GACHA_DUST_SHEET.height * boxW * 1.7 / GACHA_DUST_SHEET.cell, left: -(dustFrame % 4) * boxW * 1.7, top: -Math.floor(dustFrame / 4) * boxW * 1.7 }} />
      </View>}

      {/* Light washing over everything, gold specks flying out of the opening, and the flash at the moment it opens. */}
      <View pointerEvents="none" style={[StyleSheet.absoluteFillObject, S.additive]}>
        <Part part="glowCore" tint={tintCss} style={[S.abs, { width: width * 2.4, height: width * 2.4, left: cx - width * 1.2, top: cy - width * 1.2, opacity: glow * .1 }]} />
        {gather.map((speck, i) => <Part key={`g${i}`} part="glowCore" tint={tintCss} style={[S.abs, { width: boxW * speck.size * 2.2, height: boxW * speck.size * 2.2, left: cx + speck.x * boxW - boxW * speck.size * 1.1, top: cy + speck.y * boxW - boxW * speck.size * 1.1, opacity: speck.opacity * .8 }]} />)}
        {dust.map((flake, i) => <Part key={`d${i}`} part="glowCore" tint={tintCss} style={[S.abs, { width: width * flake.size * 2.2, height: width * flake.size * 2.2, left: flake.x * width - width * flake.size * 1.1, top: flake.y * height, opacity: flake.opacity * .55 }]} />)}
        {sparkles.map((spark, i) => <Part key={i} part="glowCore" tint={tintCss} style={[S.abs, { width: boxW * spark.size * 2, height: boxW * spark.size * 2, left: cx + spark.x * boxW - boxW * spark.size, top: cy + spark.y * boxW - boxW * spark.size, opacity: spark.opacity * .7 }]} />)}
        {fall.filter(f => f.kind === 1).map((fly, i) => <Part key={`f${i}`} part="glowCore" tint="rgb(214, 236, 150)" style={[S.abs, { width: width * fly.size * 4, height: width * fly.size * 4, left: fly.x * width - width * fly.size * 2, top: fly.y * height, opacity: fly.opacity * .8 }]} />)}
      </View>
      {/* Seasons seep into one another: cherry petals, fireflies, maple leaves, snow. Petals also blow out of the opening at the burst. */}
      <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
        {[...blossoms, ...fall.filter(f => f.kind !== 1)].map((item, i) => {
          const w = width * item.size;
          const kind = 'kind' in item ? item.kind : 0;
          // Petals take on the warm light of the opening while it is bright.
          const lit = Math.min(1, glow * .5);
          const mix = (a: number, b: number) => Math.round(a * (1 - lit) + b * lit);
          const base = { position: 'absolute', opacity: item.opacity, left: item.x * width - w / 2, top: item.y * height, transform: [{ rotate: `${item.rotate}deg` }, { scaleX: item.flip }] } as const;
          if (kind === 3) return <View key={`s${i}`} style={[base, { width: w, height: w, borderRadius: w, backgroundColor: `rgb(${mix(244, 255)}, ${mix(248, 246)}, ${mix(255, 232)})` }]} />;
          if (kind === 2) return <View key={`m${i}`} style={[base, { width: w, height: w * .86, backgroundColor: `rgb(${mix(Math.round(190 + 42 * item.tone), 250)}, ${mix(Math.round(58 + 56 * item.tone), 200)}, ${mix(42, 140)})`, borderTopLeftRadius: w * .5, borderBottomRightRadius: w * .5, borderTopRightRadius: w * .12, borderBottomLeftRadius: w * .12 }]} />;
          return <View key={`p${i}`} style={[base, { width: w, height: w * .62, backgroundColor: `rgb(${mix(Math.round(255 - 9 * item.tone), 255)}, ${mix(Math.round(222 - 62 * item.tone), 244)}, ${mix(Math.round(230 - 46 * item.tone), 214)})`, borderTopLeftRadius: w * .62, borderBottomRightRadius: w * .62, borderTopRightRadius: w * .08, borderBottomLeftRadius: w * .08 }]} />;
        })}
      </View>
      {/* Kamifubuki: coloured paper slips thrown up at the burst, flashing wide and thin as they tumble. */}
      <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
        {confetti.map((slip, i) => {
          const w = width * slip.size;
          return <View key={`c${i}`} style={{ position: 'absolute', width: w * 2.2, height: w, left: slip.x * width - w, top: slip.y * height, opacity: slip.opacity, backgroundColor: CONFETTI_COLORS[Math.floor(slip.tone * CONFETTI_COLORS.length)], transform: [{ rotate: `${slip.rotate}deg` }, { scaleY: slip.flip }] }} />;
        })}
      </View>
      <View pointerEvents="none" style={[StyleSheet.absoluteFillObject, { backgroundColor: tintCss, opacity: flash * .3 }]} />
    </View>}

    {/* The curtain: shut while the cord waits, drawn aside when it is pulled. The valance and its ring stay. */}
    {!shopOpen && <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
      {curtainOpen < 1 && <>
        <View style={[S.abs, { left: 0, top: 0, width: curtainHalf, height, overflow: 'hidden', transform: [{ translateX: -curtainOpen * (curtainHalf + 8) }] }]}><RNImage accessible={false} source={theme.stage.curtainLeft} resizeMode="cover" style={{ position: 'absolute', left: '-4%', width: '104%', height: '100%' }} /></View>
        <View style={[S.abs, { left: width - curtainHalf, top: 0, width: curtainHalf, height, overflow: 'hidden', transform: [{ translateX: curtainOpen * (curtainHalf + 8) }] }]}><RNImage accessible={false} source={theme.stage.curtainRight} resizeMode="cover" style={{ width: '100%', height: '100%' }} /></View>
      </>}
      <RNImage accessible={false} source={theme.stage.valance} resizeMode="stretch" style={[S.abs, { left: 0, top: 0, width, height: width * GACHA_CURTAIN.valanceHeight / GACHA_CURTAIN.valanceWidth }]} />
    </View>}

    {/* The cord to pull. */}
    {(!playing || retracting) && !shopOpen && !ropeGone && <View {...ropePan.panHandlers} accessible accessibilityRole="button" accessibilityLabel="ひもを引いてモビーに出会う" accessibilityState={{ disabled: freePulls <= 0 }} accessibilityActions={[{ name: 'activate' }]} onAccessibilityAction={requestDraw} style={[S.ropeArea, { left: width / 2 - 52, height: Math.min(300, height * .48) + maxPull }]}>
      <Animated.View style={{ position: 'absolute', left: 0, right: 0, top: 0, alignItems: 'center', transform: [{ translateY: ropeShift }] }}><Part part="rope" style={[S.rope, { width: (Math.min(300, height * .48) + maxPull) / 4, height: Math.min(300, height * .48) + maxPull, top: -maxPull + (pull > 0 ? pull : bob) }]} /></Animated.View>
    </View>}
    {!playing && !shopOpen && freePulls > 0 && ropeReady && <View pointerEvents="none" style={[S.ropeHint, { top: ropeLength + BOB_PX + 90, opacity: Math.max(0, 1 - pull / PULL_TO_DRAW) }]}><Text style={S.ropeHintText}>下にひっぱってね</Text><MotionArrow direction="down" /></View>}

    <View style={[S.top, { top: 32 + insets.top }]}>
      <Text accessibilityRole="header" style={[S.title, ((!playing && !shopOpen) || (playing && !done && phase === 'ready')) && S.titleHidden]}>{shopOpen ? '購入' : !playing ? 'ご縁を結ぶ' : done ? 'ご縁が結ばれました' : phase === 'curtain' ? '幕が開きます' : phase === 'roll' ? 'モビーが荷を運んできました' : phase === 'settle' ? '荷が届きました' : phase === 'ready' ? '前の板を、上へ引き上げて' : phase === 'charge' ? '光が集まっています' : '光があふれています'}</Text>
      {remaining > 1 && playing && <Text style={S.count}>{index + 1} / {remaining}</Text>}
    </View>

    {showShop && !playing && <View style={[S.tabs, { top: 76 + insets.top }]} accessibilityRole="tablist">
      <Pressable accessibilityRole="tab" accessibilityState={{ selected: !shopOpen }} onPress={() => setTab('draw')} style={S.tab}><SlicedArt art={!shopOpen ? GACHA_UI_ART.tabOff : GACHA_UI_ART.tabOn} /><Text style={[S.tabText, shopOpen && S.tabTextOn]}>ひく</Text></Pressable>
      <View style={S.tabGap} />
      <Pressable accessibilityRole="tab" accessibilityState={{ selected: shopOpen }} onPress={() => setTab('shop')} style={S.tab}><SlicedArt art={shopOpen ? GACHA_UI_ART.tabOff : GACHA_UI_ART.tabOn} /><Text style={[S.tabText, !shopOpen && S.tabTextOn]}>購入</Text></Pressable>
    </View>}

    {!guided && !playing && <View pointerEvents="box-none" style={[S.status, { top: 26 + insets.top }]}><HomeStatusBar tickets={normalPulls} miniaturePasses={passes} plusActive={plusActive} show="shopRight" onOpenShop={showShop && !shopOpen ? () => setTab('shop') : undefined} /></View>}
    {!guided && !playing && <View pointerEvents="box-none" style={[S.statusLeft, { top: 26 + insets.top }]}><HomeStatusBar tickets={normalPulls} premiumTickets={premiumPulls} miniaturePasses={passes} plusActive={plusActive} show="shopLeft" onOpenShop={showShop && !shopOpen ? () => setTab('shop') : undefined} /></View>}

    {!guided && !playing && !shopOpen && !!eventButton && <View pointerEvents="box-none" style={[S.eventButton, { top: (showShop ? 124 : 96) + insets.top }]}>{eventButton}</View>}

    {/* Once the Mobby has been revealed, one tap shows it large and another tap puts it back. */}
    {canZoom && <Pressable accessibilityRole="button" accessibilityLabel={zoomed ? 'モビーを小さく戻す' : 'モビーを大きく見る'} onPress={() => setZoomed(value => !value)} style={StyleSheet.absoluteFillObject}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFillObject, { backgroundColor: '#05030A', opacity: .78 * zoomT }]} />
      {zoomT > 0 && <RNImage accessible={false} source={pet.image} resizeMode="contain" style={{ position: 'absolute', width: bigSize, height: bigSize, left: (width - bigSize) / 2, top: bigTop, opacity: Math.min(1, zoomT * 1.6), transform: [{ scale: .55 + .45 * zoomT + .08 * Math.sin(Math.min(1, zoomT) * Math.PI) }] }} />}
    </Pressable>}

    {shopOpen && <View style={[S.shop,{ top: 128 + insets.top, bottom: navShown ? lobbyBottom + 8 : 84 + insets.bottom }]}><FitToHeight><GachaShop onBuy={onBuy} onRestore={onRestore} refundDebt={refundDebt} plusActive={plusActive} priceLabels={priceLabels} weeklyPass={weeklyPass} /></FitToHeight></View>}

    {shopOpen && !navShown && <View style={[S.bottom, { bottom: 12 + insets.bottom }]}><SlicedArt art={theme.panel} corner={34} /><Button title="とじる" secondary onPress={onClose} style={S.wide} /></View>}

    {!playing && !shopOpen && normalPulls + premiumPulls <= 0 && companion && waitingSize > 40 && <RNImage accessible={false} source={companion.image} resizeMode="contain" style={{ position: 'absolute', width: waitingSize, height: waitingSize, left: (width - waitingSize) / 2, top: waitingTop }} />}

    {!playing && !shopOpen && <View onLayout={event => { const next = Math.round(event.nativeEvent.layout.height); setPanelH(previous => previous === next ? previous : next); }} style={[S.bottom, { bottom: lobbyBottom }]}><SlicedArt art={theme.panel} corner={34} />
      {unrevealed.length > 0 && !guided
        ? <>
          <Text style={S.prompt}>まだ見ていないモビーが{unrevealed.length}体います。</Text>
          <Button title="開ける" onPress={() => { setIndex(0); resetScene(); setPlaying(true); }} style={S.wide} />
        </>
        : freePulls > 0
        ? <>
          {premiumPulls > 0 && normalPulls > 0 && !ropeReady
            ? <View accessibilityRole="radiogroup" style={S.sourceRow}>
              {([['normal', '木札', normalPulls], ['premium', 'プレミアム木札', premiumPulls]] as const).map(([id, label, n]) => <Pressable key={id} accessibilityRole="radio" accessibilityState={{ selected: source === id }} accessibilityLabel={`${label} ${n}枚`} onPress={() => setChosenSource(id)} style={[S.sourceChip, source === id && (id === 'premium' ? S.sourceChipPremium : S.sourceChipOn)]}>{id === 'premium' && <RNImage accessible={false} source={PREMIUM_TAG_ICON} resizeMode="contain" style={S.sourceIcon} />}<Text style={[S.sourceText, source === id && S.sourceTextOn]}>{label} {n}枚</Text></Pressable>)}
            </View>
            : <Text style={S.small}>{source === 'premium' ? 'プレミアム木札' : '木札'} {freePulls}枚</Text>}

          {!ropeReady && <>
            <View style={S.drawRow}>
              <Button title="詳細" secondary onPress={() => setDetailOpen(true)} style={S.drawDetail} />
              <Button title="1回引く" onPress={() => { setBatch(1); setStage('rope'); }} style={S.drawOne} />
              <Button title="10回引く" disabled={freePulls < 10} onPress={() => { setBatch(10); setStage('rope'); }} style={S.drawOne} />
            </View>
            {freePulls < 10 && <Text style={S.small}>10回は、木札が10枚そろうと引けます。</Text>}
          </>}
          {ropeReady && !guided && <Button title="もどる" secondary onPress={() => setStage('lobby')} style={S.wide} />}
        </>
        : <>
          {eventTheme
            ? <Text style={S.prompt}>このガチャを引く木札がありません。{'\n'}木札は、イベントマップや巡礼を進めるともらえます。{'\n'}（購入したプレミアム木札は、通常のガチャで使えます）</Text>
            : <Text style={S.prompt}>ガチャ木札がありません。{'\n'}{showShop ? '木札を購入するか、' : ''}巡礼を進めて木札を手に入れましょう。</Text>}
          {nextHint ? <Text style={S.small}>{nextHint}</Text> : null}
          {showShop && !eventTheme && <Button title="木札を購入する" onPress={() => setTab('shop')} style={S.wide} />}
        </>}
      {/* While the rope is out, もどる is the way back; とじる would be a second back button. */}
      {!guided && !nav && !(ropeReady && freePulls > 0 && !(unrevealed.length > 0)) && <Button title="とじる" secondary onPress={onClose} style={S.wide} />}
    </View>}

    {navShown && !playing && <View onLayout={event => { const next = Math.round(event.nativeEvent.layout.height); setNavH(previous => previous === next ? previous : next); }} style={{ position: 'absolute', left: 0, right: 0, bottom: navInset }}>{nav}</View>}

    {detailOpen && <GachaDetail onClose={() => setDetailOpen(false)} freePulls={normalPulls} premiumPulls={premiumPulls} pool={pool} how={howToEarn} />}

    {/* Swiping up anywhere on the screen lifts the board, not just on the board itself. */}
    {boardEnabled && <View {...boardPan.panHandlers} style={StyleSheet.absoluteFillObject} />}

    {playing && !done && phase === 'ready' && <View pointerEvents="none" style={[S.ropeHint, { top: place.top + boxH + 18 }]}><MotionArrow direction="up" /><Text style={S.ropeHintText}>前の板を、上へ引き上げて</Text></View>}

    {playing && !(done && panelReady) && <WashiPressable plate="pill" accessibilityRole="button" accessibilityLabel="演出を省略" onPress={skip} hitSlop={10} style={[S.skip, { bottom: 16 + insets.bottom }]}><Text style={S.skipText}>スキップ</Text></WashiPressable>}

    {done && panelReady && result && pet && <View style={[S.bottom, { bottom: 12 + insets.bottom }]}><SlicedArt art={theme.panel} corner={34} />
      <Text style={S.hint}>{zoomed ? 'タップで元に戻る' : 'タップで大きく見る'}</Text>
      <Text style={S.name}>{pet.name}</Text>
      <Text style={S.badge}>{result.isNew ? 'はじめまして！' : 'また会えたね。小さなモビーがそばに来るよ'}</Text>
      <Text style={S.small} numberOfLines={2}>{pet.catchphrase}</Text>
      <Button title={index + 1 < remaining ? 'つぎへ' : remaining > 1 && !guided ? 'まとめを見る' : 'おわる'} onPress={next} style={S.wide} />
    </View>}
    {summary && <GachaSummary results={summary} onClose={finish} />}
  </View></GachaThemeContext.Provider>;
}

const S = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#302D25', overflow: 'hidden', userSelect: 'none' },
  abs: { position: 'absolute' },
  // Added to what is behind it (like real light) instead of covering it. Needs the new architecture / a browser.
  additive: { mixBlendMode: 'screen' } as object,
  mobby: { position: 'absolute' },
  petal: { position: 'absolute' },
  ropeArea: { position: 'absolute', top: 0, width: 104, alignItems: 'center' },
  rope: { position: 'absolute', top: -20, width: 34, height: 270 },
  ropeHint: { position: 'absolute', left: 0, right: 0, alignItems: 'center', gap: 6 },
  ropeHintText: { textAlign: 'center', color: '#FFF8E9', fontFamily: BRUSH, fontSize: 30, letterSpacing: 2, textShadowColor: '#000000CC', textShadowRadius: 8 },
  skip: { position: 'absolute', right: 16, minWidth: 96, minHeight: 36, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' },
  skipText: { color: '#8F3F36', fontFamily: BRUSH, fontSize: 14, letterSpacing: 1 },
  status: { position: 'absolute', right: 12, zIndex: 5 }, statusLeft: { position: 'absolute', left: 12, zIndex: 5 }, eventButton: { position: 'absolute', right: 12, zIndex: 5 },
  tabs: { position: 'absolute', left: 0, right: 0, top: 76, flexDirection: 'row', justifyContent: 'center', alignItems: 'center' },
  tabGap: { width: 56 },
  tab: { minWidth: 104, minHeight: 40, paddingHorizontal: 22, alignItems: 'center', justifyContent: 'center' },
  tabText: { color: '#D5BD98', fontFamily: BRUSH, fontSize: 15 },
  tabTextOn: { color: '#A54E42' },
  shop: { position: 'absolute', left: 16, right: 16, top: 128, bottom: 84, justifyContent: 'center' },
  top: { position: 'absolute', left: 0, right: 0, top: 32, alignItems: 'center', gap: 6, paddingHorizontal: 24 },
  // On the draw tab the cord hangs through the title, so the tabs act as the heading and the title is kept for screen readers only.
  titleHidden: { position: 'absolute', width: 1, height: 1, opacity: 0 },
  title: { color: '#FFF8E9', fontFamily: BRUSH, fontSize: 23, textAlign: 'center' },
  count: { color: '#D5BD98', fontSize: 12, letterSpacing: 1.5 },
  bottom: { position: 'absolute', left: 12, right: 12, bottom: 12, alignItems: 'center', gap: 8, paddingHorizontal: 26, paddingVertical: 24 },
  prompt: { color: '#FFF8E9', fontSize: 14, lineHeight: 22, textAlign: 'center' },
  small: { color: '#D5BD98', fontSize: 12, lineHeight: 18, textAlign: 'center' },
  name: { color: '#FFF5E2', fontFamily: BRUSH, fontSize: 25, textAlign: 'center' },
  hint: { color: '#BFA982', fontSize: 11, letterSpacing: 1.5, textAlign: 'center' },
  badge: { color: '#F6D9A3', fontFamily: SERIF, fontSize: 13, letterSpacing: 1, textAlign: 'center' },
  wide: { width: '100%', maxWidth: 350 },
  sourceRow: { flexDirection: 'row', gap: 8, justifyContent: 'center' },
  sourceChip: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, borderWidth: 1, borderColor: '#C9B79A', backgroundColor: '#FFF8E8' },
  sourceChipOn: { borderColor: '#9B443C', backgroundColor: '#F3DFCF' },
  sourceChipPremium: { borderColor: '#C99A2E', borderWidth: 2, backgroundColor: '#FBEFC2' },
  sourceIcon: { width: 16, height: 16, marginRight: 4 },
  sourceText: { color: '#6F6252', fontSize: 12 },
  sourceTextOn: { color: '#3B2A1A', fontWeight: '700' },
  drawRow: { flexDirection: 'row', gap: 8, width: '100%', maxWidth: 350 },
  drawDetail: { flex: 0.8, paddingHorizontal: 6 },
  drawOne: { flex: 1, paddingHorizontal: 6 },
  detailRoot: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', padding: 16 },
  detailCard: { width: '100%', maxWidth: 380, alignItems: 'center', gap: 8, paddingHorizontal: 26, paddingVertical: 28 },
  detailTitle: { color: '#FFF5E2', fontFamily: BRUSH, fontSize: 24, textAlign: 'center' },
  detailHead: { alignSelf: 'flex-start', color: '#F6D9A3', fontFamily: SERIF, fontSize: 14, letterSpacing: 1, marginTop: 4 },
  detailBody: { alignSelf: 'stretch', color: '#FFF8E9', fontSize: 12.5, lineHeight: 20 },
  detailNote: { color: '#D5BD98', fontSize: 12, marginVertical: 4 },
  detailGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 4 },
  detailPet: { width: 44, height: 44 },
  roster: { position: 'absolute', left: 16, right: 16, padding: 14, borderRadius: 16, backgroundColor: '#211A13E6', alignItems: 'center', gap: 10 },
  rosterTitle: { color: '#FFF5E2', fontFamily: BRUSH, fontSize: 18 },
  rosterGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  rosterCell: { width: 52, height: 52 },
  rosterImage: { width: 52, height: 52 },
  rosterCount: { position: 'absolute', right: 0, bottom: 0, color: '#FFF5E2', fontSize: 10, fontWeight: '700', backgroundColor: '#A54E42', borderRadius: 8, paddingHorizontal: 4 },
  rosterOdds: { color: '#D5BD98', fontSize: 11, textAlign: 'center' },
});
