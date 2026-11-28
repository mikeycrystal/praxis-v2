import React, { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Dimensions, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Image } from "expo-image";
import Svg, { Circle, Defs, Line, LinearGradient, Rect, Stop } from "react-native-svg";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { type EntryExitAnimationFunction, Easing, FadeIn, FadeOut, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSpring, withTiming } from "react-native-reanimated";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNewsPreferences } from "../../context/NewsPreferencesContext";
import { BiggerPicture, EntityCoverage, isPerson, loadArticleDetails, loadEntity, loadStory, searchTopicArticles, searchTopicDescription, shortPersonName, StoryArticle } from "../../lib/biggerPicture";
import { articleCoordinates, layoutStoryArticles, layoutTopicOutlets, outletDisplayName, distinctTopics, layoutArticleTopics } from "../../lib/biggerPictureLayout";
import type { ArticleMapNode, TopicOutletNode } from "../../lib/biggerPictureLayout";
import { getSourceLogo } from "../../lib/sourceLogos";
import { trackEvent } from "../../lib/analytics";
import { openPublisherArticle } from "../../lib/openPublisherArticle";
import { DEFAULT_GRAPH_POSITION, DEFAULT_GRAPH_RADIUS } from "../../lib/newsPreferences";
import { SourcesMap } from "./SourcesMap";
import { TopicIcon } from "./TopicIcon";
import type { GraphNode } from "./Nodes";

const C = { bg: "#F7F3EA", ink: "#2E2A25", green: "#8DAE73", orange: "#D9802E", amber: "#E9A24A", cream: "#FFFDFA", muted: "#8A7F72" };
// id + pending (11/24 smoothness): a level is pushed as soon as the tap's flight lands and
// fills in when its data arrives, instead of the map dimming while the server answers.
type Level = { id?: number; pending?: boolean } & (
  | { kind: "article"; label: string; article: StoryArticle; graph: BiggerPicture; reachedFrom?: { outlet: string; count: number; articles: StoryArticle[] } }
  | { kind: "topic" | "person"; label: string; articles: StoryArticle[]; description: string; entityId?: number }
  | { kind: "same_story"; label: string; graph: BiggerPicture; article: StoryArticle });
let levelSeq = 0;
// Resolves with the value if it is ready within ms, else with undefined (the promise keeps going).
const within = <T,>(promise: Promise<T>, ms: number) => Promise.race([promise.then((value) => ({ value }), () => undefined), new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), ms))]);
const emptyGraph = (article: StoryArticle): BiggerPicture => ({ outlets: [], people: [], image: article.image_url, articles: [article], outletArticles: {}, entities: [], topics: [] });
const topicArticlesFrom = (result: any) => {
  const seen = new Set<string>();
  return isTopicResult(result).map(asArticle).filter((item: StoryArticle) => {
    if (!Number.isFinite(Date.parse(item.ts_pub ?? ""))) return false;
    const key = item.title.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 60);
    if (!key || seen.has(key)) return false; seen.add(key); return true;
  });
};
const topicDescriptionFrom = (result: any, name: string) => {
  const descriptions = Array.isArray(result) ? result : result?.topics ?? result?.results ?? [];
  const match = descriptions.find((item: any) => String(item.name ?? item.topic ?? "").toLowerCase() === name.toLowerCase());
  return String(match?.description ?? "");
};
type LineItem = { key: string; x1: number; y1: number; x2: number; y2: number; stroke: string; width: number };

const isTopicResult = (result: any) => Array.isArray(result) ? result : result?.articles ?? result?.results ?? [];
const age = (ts?: string | null) => {
  const value = Date.parse(ts ?? "");
  if (!Number.isFinite(value)) return "";
  const hours = Math.max(1, Math.floor((Date.now() - value) / 3600000));
  return hours >= 24 ? `${Math.floor(hours / 24)}d ago` : `${hours}h ago`;
};
const leanColor = (x: number) => x < -25 ? "#4F7CC9" : x > 25 ? "#C9584F" : "#A99F90";
// Max 2 people, the most central to this story (Ayuka 11/22: topics lead, people second; no parties/places).
const topPeople = (entities: any[]) => entities.filter(isPerson).sort((a: any, b: any) => (Number(b?.salience) || 0) - (Number(a?.salience) || 0)).slice(0, 2);
const asArticle = (item: any): StoryArticle => ({
  article_id: Number(item.article_id ?? item.id), title: item.title ?? "", publisher: item.publisher ?? item.publisher_name ?? null,
  image_url: item.image_url ?? null, ts_pub: item.ts_pub ?? null, x: item.x ?? null, y: item.y ?? null, url: item.url ?? null,
  score: typeof item.score === "number" ? item.score : null,
});


// Motion language (N6): bubbles burst out of the center with a little bounce, fold back on exit, squish on press.
const BURST = { damping: 14, stiffness: 170, mass: 0.9 };
function burstFrom(dx: number, dy: number, index: number, reduced: boolean): EntryExitAnimationFunction | FadeIn {
  if (reduced) return FadeIn.duration(110);
  return (() => {
    "worklet";
    const delay = 60 + index * 35;
    return {
      initialValues: { opacity: 0, transform: [{ translateX: dx }, { translateY: dy }, { scale: 0.3 }] },
      animations: {
        opacity: withDelay(delay, withTiming(1, { duration: 140 })),
        transform: [{ translateX: withDelay(delay, withSpring(0, BURST)) }, { translateY: withDelay(delay, withSpring(0, BURST)) }, { scale: withDelay(delay, withSpring(1, BURST)) }],
      },
    };
  }) as unknown as EntryExitAnimationFunction;
}
const foldOut = () => {
  "worklet";
  return { initialValues: { opacity: 1, transform: [{ scale: 1 }] }, animations: { opacity: withTiming(0, { duration: 160 }), transform: [{ scale: withTiming(0.9, { duration: 160 }) }] } };
};
const riseIn = () => {
  "worklet";
  return { initialValues: { opacity: 0, transform: [{ translateY: 8 }] }, animations: { opacity: withTiming(1, { duration: 180 }), transform: [{ translateY: withTiming(0, { duration: 220, easing: Easing.out(Easing.cubic) }) }] } };
};
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
function Squish({ onPress, style, children }: { onPress: () => void; style?: any; children: React.ReactNode }) {
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return <AnimatedPressable onPress={onPress} hitSlop={6}
    onPressIn={() => { scale.value = withSpring(0.92, { damping: 15, stiffness: 320 }); }}
    onPressOut={() => { scale.value = withSpring(1, { damping: 10, stiffness: 260 }); }}
    style={[style, animated]}>{children}</AnimatedPressable>;
}

// Calm pass (Ayuka 11/23): no grid dots, lighter axes. Ground variant: "full" = blue->red across the map,
// "edge" = color only in the outer quarter on each side (neutral middle), "plain" = no color (tile borders carry lean).
export let LEAN_GROUND: "full" | "edge" | "plain" = "edge";
function LeanGround({ width, height }: { width: number; height: number }) {
  const stops = LEAN_GROUND === "full"
    ? [["0", "#CBD8EC"], ["0.38", "#E6E6E6"], ["0.5", "#F2EEE6"], ["0.62", "#EDE3DC"], ["1", "#EECDC6"]]
    : LEAN_GROUND === "edge"
      ? [["0", "#DCE4F0"], ["0.24", "#F3EFE7"], ["0.76", "#F3EFE7"], ["1", "#F2DDD8"]]
      : [["0", "#F4F0E8"], ["1", "#F4F0E8"]];
  return <View pointerEvents="none" style={StyleSheet.absoluteFill}>
    <Svg width={width} height={height}>
      <Defs><LinearGradient id="topicGround" x1="0%" y1="0%" x2="100%" y2="0%">{stops.map(([offset, color]) => <Stop key={offset} offset={offset} stopColor={color} />)}</LinearGradient></Defs>
      <Rect width={width} height={height} fill="url(#topicGround)" />
      <Line x1={width / 2} y1={0} x2={width / 2} y2={height} stroke="#B9AD9A" strokeWidth={1} strokeDasharray="3 5" opacity={0.6} />
      <Line x1={0} y1={height / 2} x2={width} y2={height / 2} stroke="#B9AD9A" strokeWidth={1} strokeDasharray="3 5" opacity={0.6} />
    </Svg>
  </View>;
}

function AxisLabels({ width, height }: { width: number; height: number }) {
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { width, height, zIndex: 20 }]}>
    <Text style={[styles.axisTag, { left: 6, top: height / 2 - 9, color: "#4F7CC9" }]}>LEFT</Text>
    <Text style={[styles.axisTag, { right: 6, top: height / 2 - 9, color: "#C9584F" }]}>RIGHT</Text>
    <Text style={[styles.axisTag, { top: 10, alignSelf: "center", color: "#6F9A5C" }]}>MORE HARD NEWS</Text>
    <Text style={[styles.axisTag, { bottom: 8, alignSelf: "center", color: "#6F9A5C" }]}>MORE OPINION</Text>
  </View>;
}

function PhotoBubble({ article, size = 54, border, onPress, count, label }: { article: StoryArticle; size?: number; border: string; onPress: () => void; count?: number; label?: string }) {
  return <Squish onPress={onPress} style={{ alignItems: "center", width: 90 }}>
    <View style={{ width: size, height: size, borderRadius: 14, borderWidth: 2, borderColor: border, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", shadowColor: "#3A2E1E", shadowOpacity: 0.14, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 3 }}>
      {article.image_url ? <Image source={{ uri: article.image_url }} transition={200} cachePolicy="memory-disk" contentFit="cover" style={{ width: size - 4, height: size - 4, borderRadius: 12, backgroundColor: "#EAE3D8" }} /> : getSourceLogo(article.publisher ?? "") ? <Image source={getSourceLogo(article.publisher ?? "")!} contentFit="contain" style={{ width: size - 18, height: size - 18 }} /> : <Text style={{ color: C.muted, fontWeight: "900" }}>{outletDisplayName(article.publisher ?? "?").slice(0, 3).toUpperCase()}</Text>}
      {!!count && count > 1 && <Text style={[styles.countBadge, { backgroundColor: border }]}>×{count}</Text>}
    </View>
    <Text numberOfLines={1} style={styles.bubbleLabel}>{label ?? outletDisplayName(article.publisher ?? "Source")}</Text>
  </Squish>;
}

function CenterArticle({ article, label, onPress }: { article: StoryArticle; label?: string; onPress?: () => void }) {
  return <View style={styles.centerArticle}>
    <TouchableOpacity disabled={!onPress} onPress={onPress} style={styles.centerHalo}>
      <View style={styles.centerRing}><Image source={article.image_url ? { uri: article.image_url } : undefined} cachePolicy="memory-disk" contentFit="cover" style={styles.centerPhoto} /></View>
    </TouchableOpacity>
    <Text style={styles.centerLabel}>{label ?? outletDisplayName(article.publisher ?? "Source")}</Text>
  </View>;
}

function MiniLeanMap({ article, otherArticles, width, height }: { article: StoryArticle; otherArticles: StoryArticle[]; width: number; height: number }) {
  const pad = Math.max(8, Math.round(Math.min(width, height) * 0.1));
  const px = (v: number) => pad + ((v + 100) / 200) * (width - pad * 2);
  const py = (v: number) => pad + ((100 - v) / 200) * (height - pad * 2);
  const x = articleCoordinates(article.x), y = articleCoordinates(article.y);
  const small = width < 120;
  const gid = small ? "miniGroundS" : "miniGroundL";
  const dotX = px(x), dotY = py(y);
  const labelLeft = dotX > width / 2 ? dotX - 84 : dotX + 12;
  return <View style={{ width, height, borderRadius: small ? 10 : 12, overflow: "hidden", borderWidth: 1, borderColor: "#E6DCCB" }}>
    <Svg width={width} height={height}>
      <Defs><LinearGradient id={gid} x1="0%" y1="0%" x2="100%" y2="0%"><Stop offset="0" stopColor="#DDE3EA" /><Stop offset="0.5" stopColor="#EFE9DF" /><Stop offset="1" stopColor="#F0DFD8" /></LinearGradient></Defs>
      <Rect width={width} height={height} fill={`url(#${gid})`} />
      <Line x1={width / 2} y1={0} x2={width / 2} y2={height} stroke="#BFB3A1" strokeDasharray="4 4" />
      <Line x1={0} y1={height / 2} x2={width} y2={height / 2} stroke="#BFB3A1" strokeDasharray="4 4" />
      {!small && otherArticles.filter((item) => item.article_id !== article.article_id && item.x != null && item.y != null).map((item) =>
        <Circle key={item.article_id} cx={px(articleCoordinates(item.x))} cy={py(articleCoordinates(item.y))} r={5} fill={leanColor(articleCoordinates(item.x))} opacity={0.35} />)}
      {article.x != null && article.y != null ? <>
        <Circle cx={dotX} cy={dotY} r={small ? 9 : 14} fill={leanColor(x)} opacity={0.18} />
        <Circle cx={dotX} cy={dotY} r={small ? 5 : 8} fill={leanColor(x)} stroke="white" strokeWidth={small ? 2 : 3} />
      </> : null}
    </Svg>
    {!small ? <>
      <Text style={[styles.miniAxis, { top: 6, left: 0, right: 0, textAlign: "center", color: "#6F9A5C" }]}>HARD NEWS</Text>
      <Text style={[styles.miniAxis, { bottom: 6, left: 0, right: 0, textAlign: "center", color: "#6F9A5C" }]}>OPINION</Text>
      <Text style={[styles.miniAxis, { left: 8, top: height / 2 + 4, color: "#4F7CC9" }]}>LEFT</Text>
      <Text style={[styles.miniAxis, { right: 8, top: height / 2 + 4, color: "#C9584F" }]}>RIGHT</Text>
      {article.x != null && article.y != null ? <Text style={[styles.thisArticle, { left: Math.max(4, Math.min(width - 80, labelLeft)), top: Math.max(4, Math.min(height - 20, dotY - 8)) }]}>This article</Text> : null}
    </> : null}
  </View>;
}

function LeanTags({ article, inline = false }: { article: StoryArticle; inline?: boolean }) {
  const x = articleCoordinates(article.x), y = articleCoordinates(article.y);
  return <View style={[styles.leanTags, inline && { marginTop: 0, flexWrap: "nowrap" }]}>
    <Text style={[styles.leanTag, x > 25 ? { color: "#A63A45", backgroundColor: "#E96C782B" } : x < -25 ? { color: "#2F5AA8", backgroundColor: "#4F7CC92B" } : { color: "#6B645B", backgroundColor: "#B9AD9B33" }]}>↔ {x > 25 ? "Leans right" : x < -25 ? "Leans left" : "Center"}</Text>
    <Text style={[styles.leanTag, { color: "#9A6315", backgroundColor: "#F0B05733" }]}>↕ {y > 30 ? "Hard news" : y < -30 ? "Opinion" : "News + opinion"}</Text>
  </View>;
}

function ArticleMapCard({ article, otherArticles, compact = false }: { article: StoryArticle; otherArticles: StoryArticle[]; compact?: boolean }) {
  const width = Math.round(Math.min(Dimensions.get("window").width, 600) - 60);
  if (compact) return <View style={styles.compactLean}>
    <MiniLeanMap article={article} otherArticles={otherArticles} width={58} height={58} />
    <View style={{ flex: 1 }}><LeanTags article={article} /><Text style={styles.swipeWhy}>↑ Swipe up for why</Text></View>
  </View>;
  return <View style={[styles.leanCard, { alignItems: "center" }]}>
    <MiniLeanMap article={article} otherArticles={otherArticles} width={width} height={150} />
    <LeanTags article={article} />
  </View>;
}

const leanWord = (x: number) => x > 25 ? "Leans right" : x < -25 ? "Leans left" : "Center";
const typeWord = (y: number) => y > 30 ? "Hard news" : y < -30 ? "Opinion" : "News + opinion";
const typeSliderWord = (y: number) => y > 30 ? "Mostly hard news" : y < -30 ? "Mostly opinion" : "News + opinion";
// Summaries arrive cut mid-sentence ("I'm the underdog in this race...."): end on the last whole sentence.
const wholeSentences = (text: string) => {
  const t = text.trim();
  if (/[.!?]["”’)]?$/.test(t) && !/(\.\.\.|…)$/.test(t)) return t;
  const body = t.replace(/\s*(\.{3,}|…)$/, "");
  let cut = -1;
  for (const m of body.matchAll(/[.!?]["”’)]?(?=\s+["“‘(]?[A-Z])/g)) cut = (m.index ?? 0) + m[0].length;
  return cut >= 60 ? body.slice(0, cut) : t;
};
const firstSentence = (text: string) => { const m = text.match(/^.*?[.!?](\s|$)/); return (m ? m[0] : text).trim(); };

// Editorial sheet (Ayuka picked A + C sliders 11/23).
function SourceMeta({ article, big = false }: { article: StoryArticle; big?: boolean }) {
  const logo = getSourceLogo(article.publisher ?? "");
  return <View style={styles.srcMeta}>
    {logo ? <Image source={logo} contentFit="contain" style={styles.srcLogo} /> : null}
    <Text numberOfLines={1} style={[styles.srcText, big && { fontSize: 13 }]}><Text style={styles.srcName}>{outletDisplayName(article.publisher ?? "Source")}</Text>{age(article.ts_pub) ? `  ·  ${age(article.ts_pub)}` : ""}</Text>
  </View>;
}

function LeanSlider({ value, left, right, label, colors, knob }: { value: number; left: string; right: string; label: string; colors: [string, string, string]; knob: string }) {
  const pct = Math.max(4, Math.min(96, (value + 100) / 2));
  const id = `ls${left}${right}`.replace(/\W/g, "");
  return <View style={{ marginTop: 16 }}>
    <View style={{ height: 16, justifyContent: "center" }}>
      <Svg width="100%" height={6} style={{ borderRadius: 3, overflow: "hidden" }}>
        <Defs><LinearGradient id={id} x1="0%" y1="0%" x2="100%" y2="0%"><Stop offset="0" stopColor={colors[0]} /><Stop offset="0.5" stopColor={colors[1]} /><Stop offset="1" stopColor={colors[2]} /></LinearGradient></Defs>
        <Rect width="100%" height={6} rx={3} fill={`url(#${id})`} />
      </Svg>
      <View style={[styles.sliderKnob, { left: `${pct}%`, backgroundColor: knob }]} />
    </View>
    <View style={styles.sliderLabels}><Text style={styles.sliderEnd}>{left}</Text><Text style={styles.sliderMid}>{label}</Text><Text style={styles.sliderEnd}>{right}</Text></View>
  </View>;
}

// Short card (Ayuka 11/23): title + photo + tags + Read; swipe up for summary, why, other articles.
const SHEET_COLLAPSED = 236;

export function BiggerPictureGraph({ story, articleId, onClose }: { story: BiggerPicture; articleId: string; onClose: () => void }) {
  const { applyQueryPreferences } = useNewsPreferences();
  const insets = useSafeAreaInsets();
  const { width, height } = Dimensions.get("window");
  const mapHeight = Math.max(330, height - insets.top - 64 - SHEET_COLLAPSED + 24);
  const [stack, setStack] = useState<Level[]>([]);
  const stackRef = useRef<Level[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [added, setAdded] = useState(false);
  const [notice, setNotice] = useState("");
  const [flightVisual, setFlightVisual] = useState<{ kind: "article" | "topic" | "person"; label: string; image?: string | null } | null>(null);
  const reducedMotion = useReducedMotion();
  const loadingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [details, setDetails] = useState<Record<number, StoryArticle>>({});
  const current = stack.at(-1);
  const trailRef = useRef<ScrollView>(null);
  const sheetHeight = useSharedValue(SHEET_COLLAPSED);
  const panStart = useSharedValue(SHEET_COLLAPSED);
  const mapScale = useSharedValue(1);
  const mapX = useSharedValue(0);
  const mapY = useSharedValue(0);
  const flightX = useSharedValue(0);
  const flightY = useSharedValue(0);
  const flightScale = useSharedValue(1);
  const flightPulse = useSharedValue(0);
  const sheetStyle = useAnimatedStyle(() => ({ height: sheetHeight.value }));
  const flightStyle = useAnimatedStyle(() => ({ left: flightX.value, top: flightY.value, transform: [{ scale: flightScale.value }], opacity: 1 - flightPulse.value * 0.18 }));
  const beginLoading = useCallback(() => {
    if (loadingTimer.current) clearTimeout(loadingTimer.current);
    loadingTimer.current = setTimeout(() => {
      setLoading(true);
      if (!reducedMotion) flightPulse.value = withRepeat(withTiming(1, { duration: 650 }), -1, true);
    }, 120);
  }, [reducedMotion, flightPulse]);
  const endLoading = useCallback(() => {
    if (loadingTimer.current) clearTimeout(loadingTimer.current);
    loadingTimer.current = null;
    flightPulse.value = withTiming(0, { duration: 100 });
    setLoading(false);
  }, [flightPulse]);
  const startFlight = useCallback((kind: "article" | "topic" | "person", label: string, image: string | null | undefined, x: number, y: number) => {
    setFlightVisual({ kind, label, image });
    // Topics and people land exactly on the new center circle (same size, same icon) for continuity.
    const hub = kind !== "article";
    flightX.value = x - 34;
    flightY.value = y - 34;
    flightScale.value = hub ? 52 / 68 : 1;
    const duration = reducedMotion ? 120 : 380;
    const spring = reducedMotion ? undefined : { damping: 13, stiffness: 165, mass: 0.8 };
    const targetY = hub ? mapHeight * 0.43 - 14 - 34 : mapHeight * 0.43 - 34;
    const targetScale = hub ? 1 : 1.25;
    flightScale.value = reducedMotion ? withTiming(hub ? 1 : 1.08, { duration }) : withSpring(targetScale, spring);
    flightX.value = reducedMotion ? withTiming(width / 2 - 34, { duration }) : withSpring(width / 2 - 34, spring);
    flightY.value = reducedMotion ? withTiming(targetY, { duration }) : withSpring(targetY, spring);
  }, [flightX, flightY, flightScale, width, mapHeight, reducedMotion]);
  const collapsed = useCallback(() => { sheetHeight.value = withSpring(SHEET_COLLAPSED, { damping: 24, stiffness: 210 }); setExpanded(false); }, [sheetHeight]);
  const toggleSheet = useCallback(() => {
    const next = expanded ? SHEET_COLLAPSED : height * 0.72;
    sheetHeight.value = withSpring(next, { damping: 24, stiffness: 210 });
    setExpanded(!expanded);
  }, [expanded, height, sheetHeight]);
  const pan = useMemo(() => Gesture.Pan().activeOffsetY([-10, 10]).onStart(() => { panStart.value = sheetHeight.value; }).onUpdate((event) => {
    sheetHeight.value = Math.max(160, Math.min(height * 0.72, panStart.value - event.translationY));
  }).onEnd((event) => {
    const open = event.velocityY < -350 || sheetHeight.value > height * 0.5;
    sheetHeight.value = withSpring(open ? height * 0.72 : SHEET_COLLAPSED, { damping: 24, stiffness: 210, velocity: -event.velocityY });
    runOnJS(setExpanded)(open);
  }), [height, panStart, sheetHeight]);
  const rootArticle = useMemo(() => details[Number(articleId)] ?? story.articles.find((item) => String(item.article_id) === articleId) ?? story.articles[0], [details, articleId, story.articles]);
  useEffect(() => { if (rootArticle) void loadArticleDetails(rootArticle.article_id).then((item) => setDetails((current) => ({ ...current, [item.article_id]: item }))).catch(() => undefined); }, [rootArticle?.article_id]);
  const push = useCallback((level: Level) => {
    const next = [...stackRef.current, level];
    setFlightVisual(null);
    stackRef.current = next;
    setStack(next);
    setExpanded(false);
    sheetHeight.value = withTiming(SHEET_COLLAPSED, { duration: 180 });
    mapScale.value = withTiming(1, { duration: 250, easing: Easing.inOut(Easing.cubic) });
    mapX.value = withTiming(0, { duration: 250 }); mapY.value = withTiming(0, { duration: 250 });
  }, [sheetHeight, mapScale, mapX, mapY]);
  const popTo = useCallback((index: number) => {
    const next = stackRef.current.slice(0, index);
    stackRef.current = next; setStack(next); collapsed();
  }, [collapsed]);
  const back = useCallback(() => {
    if (!stackRef.current.length) { onClose(); return; }
    popTo(stackRef.current.length - 1);
  }, [onClose, popTo]);
  const close = useCallback(() => onClose(), [onClose]);
  // Read goes straight to the publisher: the sheet already shows the summary and
  // the why, so the in-app article screen was a repeat step (Ayuka 11/25).
  // Falls back to that screen only when there is no publisher link.
  const openArticle = useCallback((article: StoryArticle) => {
    void trackEvent("bigger_picture_read", { article_id: String(article.article_id) });
    // Graph/cluster rows carry no link; the detail call (~0.1s, often cached) has it.
    const urlP = article.url ? Promise.resolve(article.url)
      : loadArticleDetails(article.article_id).then((detail) => detail.url, () => null);
    void urlP.then((url) => url ? openPublisherArticle(url) : Promise.reject(new Error("no url")))
      .catch(() => openArticleScreen(article));
  }, []);
  const openArticleScreen = (article: StoryArticle) => {
    router.push({ pathname: "/article/[id]", params: {
      id: String(article.article_id), title: article.title, lede: article.meta?.summary ?? "", image_url: article.image_url ?? "", url: article.url ?? "",
      publisher_name: article.publisher ?? "", ts_pub: article.ts_pub ?? "", source_context: "bigger-picture", x: article.x == null ? "" : String(article.x), y: article.y == null ? "" : String(article.y), category: "", topics: "[]",
      x_explanation: article.meta?.x_explanation ?? "", y_explanation: article.meta?.y_explanation ?? "",
    } });
  };
  // Patch a pushed level in place once its data lands (no-op if the user already left it).
  const patchLevel = useCallback((id: number, patch: (level: Level) => Level) => {
    const index = stackRef.current.findIndex((level) => level.id === id);
    if (index < 0) return;
    const next = [...stackRef.current];
    next[index] = patch(next[index]);
    stackRef.current = next; setStack(next);
  }, []);
  const dropLevel = useCallback((id: number, message: string) => {
    const index = stackRef.current.findIndex((level) => level.id === id);
    if (index < 0) return;
    const next = stackRef.current.slice(0, index);
    stackRef.current = next; setStack(next); setNotice(message);
  }, []);
  const landMs = reducedMotion ? 120 : 300;
  const enterTopic = useCallback(async (name: string) => {
    setNotice("");
    const articlesP = searchTopicArticles(name).then(topicArticlesFrom);
    const descriptionP = searchTopicDescription(name).then((result) => topicDescriptionFrom(result, name)).catch(() => "");
    const ready = await within(articlesP, landMs);
    const id = ++levelSeq;
    push({ id, kind: "topic", label: name, articles: ready?.value ?? [], description: "", pending: !ready });
    setFlightVisual(null);
    void trackEvent("bigger_picture_step", { kind: "topic", depth: stackRef.current.length });
    void descriptionP.then((description) => { if (description) patchLevel(id, (level) => ({ ...level, description } as Level)); });
    if (!ready) articlesP.then((articles) => patchLevel(id, (level) => ({ ...level, articles, pending: false } as Level)), () => dropLevel(id, "Couldn’t load this topic"));
  }, [push, patchLevel, dropLevel, landMs]);
  const enterPerson = useCallback(async (entityId: number, name: string) => {
    setNotice("");
    const payloadP = loadEntity(entityId);
    const ready = await within(payloadP, landMs);
    const id = ++levelSeq;
    const fill = (payload: EntityCoverage) => ({ articles: (payload.articles ?? []).map(asArticle), description: payload.description ?? "" });
    push({ id, kind: "person", label: name, entityId, ...(ready ? fill(ready.value) : { articles: [], description: "" }), pending: !ready });
    setFlightVisual(null);
    void trackEvent("bigger_picture_step", { kind: "person", depth: stackRef.current.length });
    if (!ready) payloadP.then((payload) => patchLevel(id, (level) => ({ ...level, ...fill(payload), pending: false } as Level)), () => dropLevel(id, "Couldn’t load this person"));
  }, [push, patchLevel, dropLevel, landMs]);
  const enterArticle = useCallback(async (article: StoryArticle, group?: TopicOutletNode) => {
    setNotice("");
    const detailP = loadArticleDetails(article.article_id).catch(() => article);
    const graphP = loadStory(String(article.article_id));
    const ready = await within(Promise.all([detailP, graphP]), landMs);
    // Hopping between one outlet's articles (the "more from" list) swaps the article in place
    // so the trail does not repeat the outlet and the list stays available.
    const top = stackRef.current[stackRef.current.length - 1];
    const sibling = !group && top?.kind === "article" && top.reachedFrom?.articles.some((item) => item.article_id === article.article_id) ? top.reachedFrom : undefined;
    if (sibling) stackRef.current = stackRef.current.slice(0, -1);
    const id = ++levelSeq;
    const known = { ...article, ...(details[article.article_id] ?? {}) };
    const normalized = ready ? { ...known, ...ready.value[0] } : known;
    if (ready) setDetails((items) => ({ ...items, [normalized.article_id]: normalized }));
    push({ id, kind: "article", label: normalized.publisher ?? "Story", article: normalized, graph: ready ? ready.value[1] ?? story : emptyGraph(normalized), pending: !ready,
      reachedFrom: sibling ?? (group && group.count > 1 ? { outlet: group.publisher, count: group.count, articles: group.articles } : undefined) });
    setFlightVisual(null);
    void trackEvent("bigger_picture_step", { kind: "article", depth: stackRef.current.length });
    if (ready) return;
    void detailP.then((detail) => {
      const merged = { ...known, ...detail };
      setDetails((items) => ({ ...items, [merged.article_id]: merged }));
      patchLevel(id, (level) => level.kind === "article" ? { ...level, article: { ...level.article, ...detail } } : level);
    });
    void graphP.then((graph) => patchLevel(id, (level) => level.kind === "article" ? { ...level, graph: graph ?? story, pending: false } : level), () => patchLevel(id, (level) => level.kind === "article" ? { ...level, graph: story, pending: false } : level));
  }, [push, story, details, patchLevel, dropLevel, landMs]);
  const enterSameStory = useCallback(() => {
    const article = current?.kind === "article" ? current.article : rootArticle;
    const graph = current?.kind === "article" ? current.graph : story;
    if (!article) return;
    push({ kind: "same_story", label: "Same story", graph, article });
    void trackEvent("bigger_picture_step", { kind: "same_story", depth: stackRef.current.length });
  }, [current, rootArticle, story, push]);
  const addTopic = useCallback(() => {
    if (current?.kind !== "topic") return;
    applyQueryPreferences({ activeQuery: { topics: [current.label], promptTerms: [] }, recommendationRequest: { prompt: "", topics: [current.label], position: DEFAULT_GRAPH_POSITION, radius: DEFAULT_GRAPH_RADIUS } });
    setAdded(true); void trackEvent("bigger_picture_add_topic", { topic: current.label });
  }, [current, applyQueryPreferences]);

  const articleLevel = current?.kind === "article" ? current : null;
  const topicLevel = current?.kind === "topic" || current?.kind === "person" ? current : null;
  const sameLevel = current?.kind === "same_story" ? current : null;
  const topicArticles = topicLevel?.articles ?? [];
  const topicNodes = useMemo(() => layoutTopicOutlets(topicArticles, width, mapHeight), [topicArticles, width, mapHeight]);
  const tapTopicOutlet = useCallback((node: TopicOutletNode) => {
    startFlight("article", node.publisher, node.pick.image_url, node.x, node.y);
    void enterArticle(node.pick);
  }, [startFlight, enterArticle]);
  const article = articleLevel?.article ?? rootArticle;
  const articleGraph = articleLevel?.graph ?? story;
  const people = useMemo(() => topPeople(articleGraph.entities), [articleGraph]);
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      const tasks: Array<() => Promise<unknown>> = [];
      if (!topicLevel && !sameLevel) {
        // Warm the topic photos too, so bubbles land with their pictures (images come from publisher CDNs, not our backend).
        // Topic search is the slow call (~2.5s server side), so all of them start first.
        const labels = distinctTopics(articleGraph.topics, 3);
        for (const label of labels) tasks.push(() => searchTopicArticles(label).then((result: any) => { const urls = isTopicResult(result).map((item: any) => item?.image_url).filter((url: unknown): url is string => typeof url === "string" && url.length > 0).slice(0, 24); if (urls.length) void Image.prefetch(urls); }));
        for (const person of people) tasks.push(() => loadEntity(person.entity_id));
        for (const label of labels) tasks.push(() => searchTopicDescription(label));
      } else if (topicLevel) {
        for (const node of topicNodes.slice(0, 8)) tasks.push(() => loadArticleDetails(node.pick.article_id), () => loadStory(String(node.pick.article_id)));
      }
      let cursor = 0;
      const worker = async () => { while (!cancelled && cursor < tasks.length) { const task = tasks[cursor++]; try { await task(); } catch { /* best effort */ } } };
      void Promise.all([worker(), worker(), worker(), worker()]);
    }, 60);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [articleLevel?.article.article_id, topicLevel?.kind, topicLevel?.label, articleGraph, topicNodes, people]);
  const articleTopics = articleGraph.topics.slice(0, 5);
  const cx = width / 2, cy = mapHeight * 0.44;
  const peoplePoints = people.map((person, index) => ({ person, x: cx + (index - (people.length - 1) / 2) * Math.min(124, width * 0.34), y: Math.max(72, cy - 170) }));
  const topicPoints = articleTopics.map((label, index) => ({ label, x: cx + (index - (articleTopics.length - 1) / 2) * Math.min(74, width * 0.2), y: Math.min(mapHeight - 55, cy + 150 + (index % 2) * 42) }));
  const articleConnections: LineItem[] = [
    ...peoplePoints.map(({ person, x, y }) => ({ key: `person-${person.entity_id}`, x1: cx, y1: cy, x2: x, y2: y, stroke: "#BEB6A9", width: 1.4 })),
    ...topicPoints.map(({ label, x, y }) => ({ key: `topic-${label}`, x1: cx, y1: cy, x2: x, y2: y, stroke: "#E2B77A", width: 1.5 })),
  ];
  const hubY = mapHeight * 0.43 - 14;
  const topicOutletCount = new Set(topicArticles.map((item) => item.publisher ?? "?")).size;
  const topicConnections: LineItem[] = topicNodes.map((node) => ({ key: node.publisher, x1: cx, y1: hubY, x2: node.x, y2: node.y - 8, stroke: leanColor(node.leanX), width: 1.25 }));
  const activeSheetArticle = article ?? story.articles.find((item) => String(item.article_id) === articleId);
  const articleGroup = articleLevel?.reachedFrom?.articles ?? (activeSheetArticle?.publisher ? articleGraph.outletArticles[activeSheetArticle.publisher] ?? [] : []);
  const kicker = topicLevel ? `${topicArticles.length} ARTICLES FROM ${topicOutletCount} OUTLETS · PLACED BY LEAN` : sameLevel ? "SAME STORY · LEAN MAP" : `${activeSheetArticle?.publisher?.toUpperCase() ?? "STORY"} · ${age(activeSheetArticle?.ts_pub).toUpperCase()}${articleLevel?.reachedFrom ? ` · NEWEST OF ${articleLevel.reachedFrom.count}` : ""}`;

  const renderArticleLevel = (focus: StoryArticle, graph: BiggerPicture) => {
    const connections = layoutArticleTopics(distinctTopics(graph.topics, 3), cx, cy, width, mapHeight);
    const persons = topPeople(graph.entities).map((person, index, all) => ({ person, x: cx + (index - (all.length - 1) / 2) * 120, y: Math.max(72, cy - 155) }));
    const lines: LineItem[] = [...connections.map((n) => ({ key: `t${n.label}`, x1: cx, y1: cy, x2: n.x, y2: n.y, stroke: "#E2B77A", width: 1.5 })), ...persons.map((n) => ({ key: `p${n.person.entity_id}`, x1: cx, y1: cy, x2: n.x, y2: n.y, stroke: "#BEB6A9", width: 1.4 }))];
    return <View style={{ width, height: mapHeight }}>
      <Animated.View pointerEvents="none" entering={FadeIn.delay(reducedMotion ? 0 : 220).duration(200)} style={StyleSheet.absoluteFill}><Svg width={width} height={mapHeight}>{lines.map((line) => <Line key={line.key} x1={line.x1} y1={line.y1} x2={line.x2} y2={line.y2} stroke={line.stroke} strokeWidth={line.width} />)}</Svg></Animated.View>
      {persons.map(({ person, x, y }, index) => {
        const initials = person.name.split(/\s+/).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
        return <Animated.View key={person.entity_id} entering={burstFrom(cx - x, cy - y, index, reducedMotion)} style={[styles.personBubble, { left: x - 32, top: y - 30 }]}><Squish onPress={() => { startFlight("person", person.name, null, x, y); void enterPerson(person.entity_id, person.name); }} style={{ alignItems: "center", width: "100%" }}><View style={styles.personCircle}><Text style={styles.initials}>{initials}</Text></View><Text numberOfLines={1} style={styles.personName}>{shortPersonName(person.name)}</Text></Squish></Animated.View>;
      })}
      {connections.map((node, index) => <Animated.View key={node.label} entering={burstFrom(cx - node.x, cy - node.y, persons.length + index, reducedMotion)} style={[styles.topicBubble, { left: node.x - 62, top: node.y - 26 }]}><Squish onPress={() => { startFlight("topic", node.label, null, node.x, node.y); void enterTopic(node.label); }} style={{ alignItems: "center", width: "100%" }}><View style={styles.topicCircle}><TopicIcon label={node.label} /></View><Text numberOfLines={3} style={styles.topicName}>{node.label}</Text></Squish></Animated.View>)}
      {articleLevel?.pending ? null : <TouchableOpacity onPress={enterSameStory} style={[styles.sameStory, { left: Math.min(width - 126, cx + 78), top: cy - 28 }]}><Text style={{ color: "white", fontWeight: "800", fontSize: 12 }}>◐ Same story</Text></TouchableOpacity>}
      <CenterArticle article={focus} label={stack.length === 0 ? "This story" : outletDisplayName(focus.publisher ?? "Source")} />
    </View>;
  };

  const renderTopicLevel = () => <View style={{ width, height: mapHeight }}>
    <LeanGround width={width} height={mapHeight} />
    <Animated.View pointerEvents="none" entering={FadeIn.delay(reducedMotion ? 0 : 220).duration(200)} style={StyleSheet.absoluteFill}><Svg width={width} height={mapHeight}>
      {topicConnections.map((line) => <Line key={line.key} x1={line.x1} y1={line.y1} x2={line.x2} y2={line.y2} stroke={line.stroke} strokeWidth={1} opacity={0.35} />)}
      {/* If a bubble had to be nudged off its rated spot to avoid overlap, a ring + thin tether marks the exact spot. */}
      {topicNodes.filter((node) => node.homeX != null && node.homeY != null && Math.hypot(node.x - node.homeX!, node.y - 8 - node.homeY!) > 30).map((node) => <Fragment key={`home-${node.publisher}`}>
        <Line x1={node.homeX!} y1={node.homeY!} x2={node.x} y2={node.y - 8} stroke={leanColor(node.leanX)} strokeWidth={1} strokeDasharray="1 4" strokeLinecap="round" opacity={0.45} />
        <Circle cx={node.homeX!} cy={node.homeY!} r={2.5} fill={leanColor(node.leanX)} opacity={0.6} />
      </Fragment>)}
    </Svg></Animated.View>
    <View pointerEvents="none" style={[styles.hub, { left: cx - 100, top: hubY - 34 }]}>
      {topicLevel?.kind === "person"
        ? <View style={[styles.hubCircle, styles.hubPerson]}><Text style={styles.hubInitials}>{(topicLevel?.label ?? "").split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}</Text></View>
        : <View style={[styles.hubCircle, styles.hubTopic]}><TopicIcon label={topicLevel?.label ?? ""} size={30} /></View>}
      <Text numberOfLines={2} style={styles.hubName}>{topicLevel?.label}</Text>
      {topicLevel?.pending ? <Animated.Text entering={FadeIn.delay(250).duration(200)} style={styles.pendingText}>Finding coverage…</Animated.Text> : null}
    </View>
    {topicNodes.map((node, index) => <Animated.View key={node.publisher} entering={burstFrom(cx - node.x, mapHeight * 0.43 - node.y, index, reducedMotion)} style={[styles.photoNode, { left: node.x - 45, top: node.y - 38 }]}>
      <PhotoBubble article={node.pick} border={leanColor(node.leanX)} onPress={() => tapTopicOutlet(node)} label={outletDisplayName(node.publisher)} />
    </Animated.View>)}
    <AxisLabels width={width} height={mapHeight} />
  </View>;

  const currentArticle = activeSheetArticle;
  const isNewestOfGroup = useMemo(() => {
    const group = articleLevel?.reachedFrom?.articles ?? [];
    const newest = [...group].sort((a, b) => (Date.parse(b.ts_pub ?? "") || 0) - (Date.parse(a.ts_pub ?? "") || 0))[0];
    return !!newest && newest.article_id === currentArticle?.article_id;
  }, [articleLevel, currentArticle?.article_id]);
  const sheetArticles = topicLevel ? topicArticles : articleLevel?.reachedFrom?.articles ?? articleGroup;
  const byOutlet = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of topicArticles) counts.set(item.publisher ?? "Other", (counts.get(item.publisher ?? "Other") ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [topicArticles]);
  const leanCounts = useMemo(() => {
    let left = 0, center = 0, right = 0;
    for (const item of topicArticles) {
      if (item.x == null) continue;
      const x = articleCoordinates(item.x);
      if (x < -25) left++; else if (x > 25) right++; else center++;
    }
    const total = left + center + right || 1;
    return { left: Math.round(left / total * 100), center: Math.round(center / total * 100), right: Math.round(right / total * 100) };
  }, [topicArticles]);

  return <View style={[styles.root, { paddingTop: insets.top }]}>
    <View style={styles.header}>
      <TouchableOpacity onPress={back} hitSlop={12} style={styles.icon}><Text style={styles.backGlyph}>‹</Text></TouchableOpacity>
      <View style={styles.trail}>
        <Text numberOfLines={1} style={styles.exploreTitle}>Explore <Text style={styles.exploreHint}>· {topicLevel ? "tap an outlet to read it" : sameLevel ? "tap an outlet to compare" : "tap a topic or person"}</Text></Text>
        <ScrollView ref={trailRef} horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ alignItems: "center" }} onContentSizeChange={(contentWidth) => { trailRef.current?.scrollTo({ x: contentWidth, animated: !reducedMotion }); }}>
          <Text onPress={() => popTo(0)} style={[styles.crumb, !current && styles.crumbActive]}>This story</Text>
          {stack.map((level, index) => <Fragment key={`${level.kind}-${index}`}><Text style={styles.separator}> › </Text><Text numberOfLines={1} onPress={() => popTo(index + 1)} style={[styles.crumb, index === stack.length - 1 && styles.crumbActive]}>{level.label}</Text></Fragment>)}
        </ScrollView>
      </View>
      <TouchableOpacity onPress={close} hitSlop={12} style={styles.icon}><Text style={styles.closeGlyph}>×</Text></TouchableOpacity>
    </View>
    <View style={[styles.map, { height: mapHeight }]}>
      <Animated.View key={current ? `${current.kind}:${current.label}` : "root-article"} entering={FadeIn.duration(reducedMotion ? 110 : 140)} exiting={reducedMotion ? FadeOut.duration(80) : foldOut} style={[StyleSheet.absoluteFill, loading && { opacity: 0.5 }]}>
        {!topicLevel && !sameLevel && currentArticle ? renderArticleLevel(currentArticle, articleGraph) : null}
        {topicLevel ? renderTopicLevel() : null}
      {sameLevel ? <SourcesMap nodes={layoutStoryArticles(sameLevel.graph.articles, width, mapHeight, undefined, sameLevel.graph.articles, "map", { root: sameLevel.article })} width={width} height={mapHeight} selectedId={undefined} ownId={String(sameLevel.article.article_id)} ownImage={sameLevel.article.image_url} centerKey={String(sameLevel.article.article_id)} centerLabel={"This story"} onSelect={(node: ArticleMapNode) => void enterArticle(node.article)} mapScale={mapScale} mapX={mapX} mapY={mapY} /> : null}
      </Animated.View>
      {flightVisual ? <Animated.View pointerEvents="none" style={[styles.flight, { borderColor: flightVisual.kind === "topic" ? "#F0C98A" : flightVisual.kind === "person" ? C.green : "white", borderWidth: flightVisual.kind === "topic" ? 2 : 3, backgroundColor: flightVisual.kind === "topic" ? "#FFF4E3" : "white", alignItems: "center", justifyContent: "center" }, flightStyle]}>{flightVisual.image ? <Image source={{ uri: flightVisual.image }} cachePolicy="memory-disk" contentFit="cover" style={{ width: 62, height: 62, borderRadius: 31 }} /> : <Text style={{ color: flightVisual.kind === "topic" ? "#4A3B22" : "#527044", fontSize: 16, fontWeight: "900" }}>{flightVisual.kind === "topic" ? <TopicIcon label={flightVisual.label} size={30} /> : flightVisual.kind === "person" ? flightVisual.label.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase() : flightVisual.label.slice(0, 3)}</Text>}</Animated.View> : null}
      {loading ? <View pointerEvents="none" style={styles.dim} /> : null}
      {notice ? <Text style={styles.toast}>{notice}</Text> : null}
    </View>
    <Animated.View style={[styles.sheet, sheetStyle]}>
      <GestureDetector gesture={pan}><TouchableOpacity onPress={toggleSheet} style={styles.grabArea}><View style={styles.grabber} /></TouchableOpacity></GestureDetector>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 95 }} showsVerticalScrollIndicator={false}>
        <Animated.View key={topicLevel ? `t:${topicLevel.kind}:${topicLevel.label}` : sameLevel ? "same" : `a:${currentArticle?.article_id ?? "root"}`} entering={reducedMotion ? FadeIn.duration(110) : riseIn}>
        {topicLevel || sameLevel || !currentArticle ? <Text style={[styles.kicker, topicLevel && { color: C.amber }]}>{topicLevel ? (topicLevel.pending ? "FINDING COVERAGE…" : `${topicArticles.length} ARTICLES FROM ${topicOutletCount} OUTLETS · PLACED BY LEAN`) : sameLevel ? "SAME STORY · LEAN MAP" : `${currentArticle?.publisher?.toUpperCase() ?? "STORY"} · ${age(currentArticle?.ts_pub).toUpperCase()}${articleLevel?.reachedFrom && isNewestOfGroup ? ` · NEWEST OF ${articleLevel.reachedFrom.count}` : ""}`}</Text> : null}
        {topicLevel ? <>
          <Text style={styles.sheetTitle}>{topicLevel.label}</Text>
          {!!topicLevel.description && <Text numberOfLines={expanded ? undefined : 2} style={styles.summary}>{topicLevel.description}</Text>}
          <TouchableOpacity onPress={addTopic} style={[styles.addButton, added && { backgroundColor: C.green }]}><Text style={styles.addText}>{added ? "Added ✓" : "+ Add to my feed"}</Text></TouchableOpacity>
          {!expanded && !topicLevel.pending ? <TouchableOpacity onPress={toggleSheet}><Text style={styles.swipeMore}>↑ Where coverage leans, all {topicArticles.length} articles</Text></TouchableOpacity> : null}
          {expanded ? <>
            <Text style={styles.sectionTitle}>WHERE THE COVERAGE LEANS</Text>
            <View style={styles.leanBar}><View style={{ flex: leanCounts.left, backgroundColor: "#4F7CC9" }} /><View style={{ flex: leanCounts.center, backgroundColor: "#B9AD9B" }} /><View style={{ flex: leanCounts.right, backgroundColor: "#C9584F" }} /></View>
            <Text style={styles.barLabels}>LEFT {leanCounts.left}%    CENTER {leanCounts.center}%    RIGHT {leanCounts.right}%</Text>
            <Text style={styles.sectionTitle}>MOST COVERAGE FROM</Text><View style={styles.outletChips}>{byOutlet.map(([name, count]) => <Text key={name} style={styles.outletChip}>{outletDisplayName(name)} ×{count}</Text>)}</View>
            <Text style={styles.sectionTitle}>LATEST</Text>{topicArticles.slice(0, 30).map((item) => <ArticleRow key={item.article_id} article={details[item.article_id] ?? item} onPress={() => void enterArticle(item)} />)}
          </> : null}
        </> : currentArticle ? <>
          {expanded && currentArticle.image_url ? <Image source={{ uri: currentArticle.image_url }} transition={200} cachePolicy="memory-disk" contentFit="cover" style={styles.edHero} /> : null}
          <SourceMeta article={currentArticle} big={expanded} />
          <Text style={[styles.edTitle, expanded && styles.edTitleBig]} numberOfLines={!expanded ? 3 : undefined}>{currentArticle.title}</Text>
          {!expanded ? <>
            <View style={styles.edRow}>
              <View style={[styles.edDot, { backgroundColor: leanColor(articleCoordinates(currentArticle.x)) }]} />
              <Text style={styles.edRowText}>{leanWord(articleCoordinates(currentArticle.x))}<Text style={styles.edSep}>  ·  </Text>{typeWord(articleCoordinates(currentArticle.y))}</Text>
              <View style={{ flex: 1 }} />
              <TouchableOpacity onPress={() => openArticle(currentArticle)} style={styles.edRead}><Text style={styles.edReadText}>Read ›</Text></TouchableOpacity>
            </View>
            <TouchableOpacity onPress={toggleSheet}><Text style={styles.edHint}>Swipe up for summary and why it's placed here{articleLevel?.reachedFrom && articleLevel.reachedFrom.count > 1 ? `, ${articleLevel.reachedFrom.count - 1} more from ${outletDisplayName(articleLevel.reachedFrom.outlet)}` : ""}</Text></TouchableOpacity>
          </> : <>
            {!!currentArticle.meta?.summary && <Text style={styles.edBody}>{wholeSentences(currentArticle.meta.summary)}</Text>}
            {currentArticle.x != null || currentArticle.y != null ? <>
              <Text style={styles.edH}>{currentArticle.meta?.x_explanation || currentArticle.meta?.y_explanation ? "Why it's placed here" : "Where it leans"}</Text>
              {currentArticle.x != null ? <>
                <LeanSlider value={articleCoordinates(currentArticle.x)} left="Left" right="Right" label={leanWord(articleCoordinates(currentArticle.x))} colors={["#4F7CC9", "#D9D2C6", "#C9584F"]} knob={leanColor(articleCoordinates(currentArticle.x))} />
                {!!currentArticle.meta?.x_explanation && <Text style={styles.edExp}>{currentArticle.meta.x_explanation}</Text>}
              </> : null}
              {currentArticle.y != null ? <>
                <LeanSlider value={-articleCoordinates(currentArticle.y)} left="News" right="Opinion" label={typeSliderWord(articleCoordinates(currentArticle.y))} colors={["#6F9A5C", "#D9D2C6", "#C9A36A"]} knob="#6F9A5C" />
                {!!currentArticle.meta?.y_explanation && <Text style={styles.edExp}>{currentArticle.meta.y_explanation}</Text>}
              </> : null}
            </> : null}
            {articleGroup.length > 1 ? <><Text style={styles.edH}>More from {outletDisplayName(currentArticle.publisher ?? "this outlet")}</Text>{articleGroup.filter((item) => item.article_id !== currentArticle.article_id).map((item) => <ArticleRow key={item.article_id} article={item} onPress={() => void enterArticle(item)} />)}</> : null}
          </>}
        </> : <>
          <Text style={styles.sheetTitle}>Same story coverage</Text>
          {expanded ? (sameLevel?.graph.articles ?? []).map((item) => <ArticleRow key={item.article_id} article={item} onPress={() => openArticle(item)} />) : null}
        </>}
        </Animated.View>
      </ScrollView>
      {expanded && currentArticle && !topicLevel && !sameLevel ? <View style={styles.pinned}><TouchableOpacity onPress={() => openArticle(currentArticle)} style={styles.edBtn}><Text style={styles.edBtnText}>Read on {outletDisplayName(currentArticle.publisher ?? "the site")}</Text></TouchableOpacity></View> : null}
    </Animated.View>
  </View>;
}

function ArticleRow({ article, onPress }: { article: StoryArticle; onPress: () => void }) {
  return <TouchableOpacity style={styles.articleRow} onPress={onPress}>
    <Image source={article.image_url ? { uri: article.image_url } : undefined} cachePolicy="memory-disk" contentFit="cover" style={styles.rowThumb} />
    <View style={{ flex: 1 }}><Text numberOfLines={2} style={styles.rowTitle}>{article.title}</Text><Text style={styles.rowMeta}>{outletDisplayName(article.publisher ?? "Source")}{age(article.ts_pub) ? ` · ${age(article.ts_pub)}` : ""}{article.x != null ? <Text style={{ color: leanColor(articleCoordinates(article.x)) }}> · {leanWord(articleCoordinates(article.x))}</Text> : null}</Text></View>
  </TouchableOpacity>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg }, map: { position: "relative", overflow: "hidden" },
  header: { height: 64, flexDirection: "row", alignItems: "center", paddingHorizontal: 12, gap: 8, zIndex: 30, elevation: 30, backgroundColor: C.bg },
  icon: { width: 40, height: 40, borderRadius: 13, backgroundColor: "#FFFDFA", borderWidth: 1, borderColor: "#E2D8C6", alignItems: "center", justifyContent: "center", zIndex: 31, elevation: 31 },
  backGlyph: { fontSize: 29, lineHeight: 32, marginTop: -5, color: C.ink }, closeGlyph: { fontSize: 25, color: C.ink }, trail: { flex: 1, height: 48, backgroundColor: "#ECE5D8", borderRadius: 12, paddingHorizontal: 11, justifyContent: "center", gap: 2 }, exploreTitle: { color: C.ink, fontSize: 14, fontWeight: "900" }, exploreHint: { color: "#8A7F72", fontSize: 11, fontWeight: "600" }, crumb: { fontSize: 11, color: "#7A7066", fontWeight: "700", maxWidth: 110 }, crumbActive: { color: C.ink, fontWeight: "900" }, separator: { color: "#A49A8D", fontSize: 12 },
  centerArticle: { position: "absolute", width: 114, height: 126, left: "50%", top: "44%", marginLeft: -57, marginTop: -54, alignItems: "center", zIndex: 8 }, centerHalo: { width: 96, height: 96, borderRadius: 48, backgroundColor: "rgba(141,174,115,.22)", alignItems: "center", justifyContent: "center" }, centerRing: { width: 84, height: 84, borderRadius: 42, borderWidth: 4, borderColor: C.green, padding: 3, backgroundColor: "white" }, centerPhoto: { width: "100%", height: "100%", borderRadius: 40 }, centerLabel: { marginTop: 4, color: "white", backgroundColor: C.ink, overflow: "hidden", borderRadius: 10, paddingHorizontal: 9, paddingVertical: 4, fontSize: 12, fontWeight: "800" },
  personBubble: { position: "absolute", width: 78, alignItems: "center", zIndex: 4 }, personCircle: { width: 58, height: 58, borderRadius: 29, borderWidth: 3, borderColor: C.green, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" }, initials: { color: "#527044", fontSize: 17, fontWeight: "900" }, personName: { marginTop: 3, color: C.ink, backgroundColor: "rgba(255,253,250,.92)", borderRadius: 7, paddingHorizontal: 5, fontSize: 11, fontWeight: "800", maxWidth: 86 },
  topicBubble: { position: "absolute", width: 124, alignItems: "center", zIndex: 5 }, topicCircle: { width: 52, height: 52, borderRadius: 26, borderWidth: 2, borderColor: "#F0C98A", backgroundColor: "#FFF4E3", alignItems: "center", justifyContent: "center" }, topicHash: { color: C.amber, fontSize: 22, fontWeight: "900" }, topicName: { marginTop: 3, color: C.ink, backgroundColor: "rgba(255,253,250,.92)", borderRadius: 7, paddingHorizontal: 5, fontSize: 10.5, lineHeight: 13, fontWeight: "800", textAlign: "center", maxWidth: 124 },
  articleTopic: { position: "absolute", flexDirection: "row", alignItems: "center", backgroundColor: "#FFF7EA", borderRadius: 20, borderWidth: 1, borderColor: "#F0C98A", paddingVertical: 5, paddingLeft: 5, paddingRight: 10, height: 34, maxWidth: 180, zIndex: 5 }, hashCircle: { width: 24, height: 24, borderRadius: 12, backgroundColor: C.amber, alignItems: "center", justifyContent: "center", marginRight: 6 }, articleTopicText: { color: "#4A3B22", fontWeight: "800", fontSize: 11.5, maxWidth: 140 }, sameStory: { position: "absolute", backgroundColor: C.ink, paddingHorizontal: 11, paddingVertical: 8, borderRadius: 17, zIndex: 10 },
  axisTag: { position: "absolute", fontSize: 8.5, fontWeight: "700", letterSpacing: 1.4, zIndex: 20, opacity: 0.75, paddingHorizontal: 4 }, hub: { position: "absolute", width: 200, alignItems: "center", zIndex: 7 }, hubCircle: { width: 68, height: 68, borderRadius: 34, alignItems: "center", justifyContent: "center" }, hubTopic: { backgroundColor: "#FFF4E3", borderWidth: 2, borderColor: "#F0C98A" }, hubPerson: { backgroundColor: "#fff", borderWidth: 3, borderColor: C.green }, hubInitials: { color: "#527044", fontSize: 20, fontWeight: "900" }, pendingText: { marginTop: 8, color: C.muted, fontSize: 11.5, fontWeight: "600" }, hubName: { marginTop: 5, color: "#4A3B22", fontWeight: "800", fontSize: 13.5, lineHeight: 17, textAlign: "center", backgroundColor: "rgba(255,253,250,.94)", borderRadius: 9, paddingHorizontal: 8, paddingVertical: 2, overflow: "hidden" },
  topicCenter: { position: "absolute", width: 200, alignItems: "center", paddingVertical: 8, paddingHorizontal: 14, borderRadius: 24, backgroundColor: "#FFF7EA", borderWidth: 2, borderColor: "#E9A24A", zIndex: 7 }, topicCenterText: { color: "#4A3B22", fontWeight: "900", fontSize: 14, textAlign: "center" }, photoNode: { position: "absolute", width: 90, height: 95, alignItems: "center", zIndex: 5 }, countBadge: { position: "absolute", right: -9, top: -7, borderRadius: 10, paddingHorizontal: 5, color: "white", borderWidth: 2, borderColor: C.bg, overflow: "hidden", fontSize: 10, fontWeight: "900" }, bubbleLabel: { marginTop: 4, paddingHorizontal: 2, color: "#3B342B", maxWidth: 92, fontSize: 10, fontWeight: "700", textAlign: "center", textShadowColor: "rgba(255,253,248,.95)", textShadowRadius: 4, textShadowOffset: { width: 0, height: 0 } }, extraDot: { position: "absolute", width: 7, height: 7, borderRadius: 4, borderWidth: 1, borderColor: "white", zIndex: 8 },
  sheet: { position: "absolute", bottom: 0, left: 0, right: 0, backgroundColor: C.cream, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 3, elevation: 12, shadowColor: "#382F24", shadowOpacity: .14, shadowRadius: 10, zIndex: 20 }, grabArea: { height: 30, alignItems: "center", justifyContent: "center" }, grabber: { width: 42, height: 5, borderRadius: 4, backgroundColor: "#DED4C4" }, kicker: { color: C.muted, fontFamily: "Georgia", fontSize: 10, letterSpacing: 1.1, fontWeight: "800", marginBottom: 5 }, sheetTitle: { color: C.ink, fontSize: 18, lineHeight: 23, fontWeight: "900", marginBottom: 7 }, summary: { color: "#403930", fontSize: 13, lineHeight: 18, marginTop: 4 }, summaryLabel: { color: "#6F9A57", fontSize: 10, fontWeight: "900", letterSpacing: .8 }, articleHeading: { flexDirection: "row", gap: 10, alignItems: "flex-start" }, headingThumb: { width: 62, height: 62, borderRadius: 12, backgroundColor: "#EAE3D8" },
  leanCard: { borderWidth: 1, borderColor: "#ECE3D3", backgroundColor: "#FBF8F1", borderRadius: 16, padding: 9, marginTop: 9 }, compactLean: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10 }, swipeMore: { marginTop: 9, color: C.muted, fontSize: 11, fontWeight: "700" }, swipeWhy: { marginTop: 4, color: C.muted, fontSize: 11, fontWeight: "700" }, miniMap: { height: 112, backgroundColor: "#F3EFE6", borderRadius: 11, overflow: "hidden", borderWidth: 1, borderColor: "#E6DCCB" }, miniDotLayer: { position: "absolute", inset: 0 }, miniAxis: { position: "absolute", zIndex: 3, fontSize: 8, letterSpacing: 1, fontWeight: "900" }, thisArticle: { position: "absolute", backgroundColor: "#FFFDFA", color: C.ink, fontSize: 9, fontWeight: "800", paddingHorizontal: 5, borderRadius: 6, zIndex: 4 }, leanTags: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 }, leanTag: { overflow: "hidden", borderRadius: 12, paddingHorizontal: 8, paddingVertical: 5, fontSize: 10.5, fontWeight: "900" }, explanation: { marginTop: 9, padding: 10, borderRadius: 12, color: "#403930", backgroundColor: "#F3EFE6", fontSize: 12, lineHeight: 17 }, explanationTitle: { color: "#9A3C37", fontWeight: "900" },
  actionRow: { flexDirection: "row", alignItems: "center", gap: 9, marginTop: 10, flexWrap: "wrap" }, readButton: { backgroundColor: C.ink, borderRadius: 16, paddingHorizontal: 15, paddingVertical: 10, alignSelf: "flex-start" }, readText: { color: "white", fontSize: 13, fontWeight: "900" }, domain: { color: "#D0C7BC", fontWeight: "600", fontSize: 10 }, moreButton: { borderWidth: 1, borderColor: "#E2D8C6", borderRadius: 16, paddingHorizontal: 10, paddingVertical: 8 }, moreText: { color: C.muted, fontSize: 10, fontWeight: "800" }, hint: { color: C.muted, fontSize: 10, fontWeight: "700" },
  srcMeta: { flexDirection: "row", alignItems: "center" }, srcLogo: { width: 18, height: 18, borderRadius: 5, marginRight: 7 }, srcText: { flex: 1, color: C.muted, fontSize: 12, fontWeight: "600" }, srcName: { color: "#5D554C", fontWeight: "700" },
  edTitle: { fontFamily: "Georgia", color: C.ink, fontSize: 20, lineHeight: 25, fontWeight: "700", marginTop: 6, letterSpacing: -0.2 }, edTitleBig: { fontSize: 24, lineHeight: 30, marginTop: 9 }, edRow: { flexDirection: "row", alignItems: "center", marginTop: 10 }, edDot: { width: 8, height: 8, borderRadius: 4, marginRight: 7 }, edRowText: { color: "#5D554C", fontSize: 13, fontWeight: "600" }, edSep: { color: "#C9BFB1" }, edRead: { backgroundColor: C.ink, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 9 }, edReadText: { color: "white", fontSize: 14, fontWeight: "700" }, edHint: { color: "#A39887", fontSize: 11.5, fontWeight: "600", marginTop: 8 },
  edHero: { width: "100%", height: 150, borderRadius: 16, backgroundColor: "#EAE3D8", marginBottom: 14 }, edBody: { fontFamily: "Georgia", color: "#3A342D", fontSize: 16, lineHeight: 24, marginTop: 12 }, edH: { color: C.ink, fontSize: 13, fontWeight: "800", marginTop: 24, marginBottom: 2 }, edExp: { color: "#6B6257", fontSize: 13, lineHeight: 19, marginTop: 8 },
  sliderKnob: { position: "absolute", top: 0, width: 16, height: 16, marginLeft: -8, borderRadius: 8, borderWidth: 3, borderColor: "white", shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 2 }, sliderLabels: { flexDirection: "row", justifyContent: "space-between", marginTop: 6 }, sliderEnd: { color: "#A39887", fontSize: 11, fontWeight: "600" }, sliderMid: { color: C.ink, fontSize: 11.5, fontWeight: "700" },
  edBtn: { backgroundColor: C.ink, borderRadius: 14, paddingVertical: 14, alignItems: "center" }, edBtnText: { color: "white", fontSize: 15, fontWeight: "700" },
  addButton: { backgroundColor: C.amber, borderRadius: 17, paddingVertical: 10, paddingHorizontal: 14, alignSelf: "flex-start", marginTop: 10 }, addText: { color: "white", fontWeight: "900", fontSize: 13 }, sectionTitle: { color: "#9A8F80", fontSize: 10, fontWeight: "900", letterSpacing: 1.2, marginTop: 16, marginBottom: 8 }, leanBar: { height: 10, borderRadius: 5, overflow: "hidden", flexDirection: "row", gap: 2 }, barLabels: { color: C.muted, fontSize: 9, fontWeight: "800", marginTop: 5 }, outletChips: { flexDirection: "row", flexWrap: "wrap", gap: 6 }, outletChip: { borderWidth: 1, borderColor: "#E2D8C6", backgroundColor: "#F3EEE4", color: C.ink, borderRadius: 16, paddingHorizontal: 9, paddingVertical: 6, fontSize: 11, fontWeight: "800" }, articleRow: { flexDirection: "row", alignItems: "center", gap: 11, paddingVertical: 10, borderTopWidth: 1, borderTopColor: "#F0E9DD" }, rowThumb: { width: 46, height: 46, borderRadius: 10, backgroundColor: "#EAE3D8" }, rowTitle: { color: C.ink, fontSize: 13, lineHeight: 17, fontWeight: "700" }, rowMeta: { color: C.muted, fontSize: 11.5, marginTop: 3, fontWeight: "600" }, pinned: { position: "absolute", bottom: 0, left: 0, right: 0, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 14, backgroundColor: C.cream }, flight: { position: "absolute", width: 68, height: 68, borderRadius: 34, borderWidth: 3, borderColor: "white", zIndex: 19, overflow: "hidden" }, dim: { ...StyleSheet.absoluteFillObject, backgroundColor: "transparent", zIndex: 15 }, toast: { position: "absolute", bottom: 20, left: 20, backgroundColor: C.ink, color: "white", padding: 10, borderRadius: 10, zIndex: 18 },
});
