import React, { memo, useEffect, useMemo } from "react";
import { Text, TouchableOpacity, View, StyleSheet } from "react-native";
import { Image } from "expo-image";
import Animated, { Easing, FadeIn, LinearTransition, useAnimatedStyle, withTiming, type SharedValue } from "react-native-reanimated";
import Svg, { Circle, Defs, LinearGradient, Line, Path, Pattern, Rect, Stop } from "react-native-svg";
import type { ArticleMapNode } from "../../lib/biggerPictureLayout";
import { outletDisplayName } from "../../lib/biggerPictureLayout";
import { getSourceLogo } from "../../lib/sourceLogos";

const AnimatedTouchable = Animated.createAnimatedComponent(TouchableOpacity);

const leanColor = (x: number) => x < -25 ? "#3e6fb0" : x > 25 ? "#b5473a" : "#8a8174";

// Outlets' usual spots (same table as the web version), used for faded "didn't cover it" logos.
const USUAL: Array<{ name: string; x: number; y: number }> = [
  { name: "Reuters", x: 0, y: 76 }, { name: "Apnews", x: 6, y: 72 }, { name: "The Bbc", x: -2, y: 64 }, { name: "The New York Times", x: -14, y: 50 },
  { name: "Politico", x: -2, y: 44 }, { name: "Wall Street Journal", x: 22, y: 42 }, { name: "Cnn", x: -18, y: 34 }, { name: "Fox News", x: 50, y: 28 },
  { name: "MSNBC", x: -50, y: 38 }, { name: "Vox", x: -50, y: 24 }, { name: "Breitbart", x: 60, y: -16 }, { name: "The Atlantic", x: -20, y: -36 },
  { name: "National Review", x: 46, y: -38 }, { name: "New York Post", x: 65, y: 40 }, { name: "Nbc News", x: -5, y: 66 }, { name: "Abc News", x: -5, y: 70 },
];

const Chip = memo(function Chip({ node, selected, mine, onPress }: {
  node: ArticleMapNode; selected: boolean; mine: boolean; onPress: () => void;
}) {
  const lean = leanColor(node.leanX);
  const logo = getSourceLogo(node.article.publisher ?? "");
  const name = outletDisplayName(node.article.publisher ?? "Source");
  const w = logo ? 58 : Math.max(56, Math.min(140, name.length * 8.6 + 24));
  const h = 32;
  // Chips glide to their new ring spot on each hop (native layout transition).
  return <AnimatedTouchable layout={LinearTransition.duration(350)} entering={FadeIn.duration(250)} onPress={onPress} activeOpacity={0.82} hitSlop={6} style={[
    styles.chip, { left: node.x - w / 2, top: node.y - h / 2, width: w, height: h,
      zIndex: selected ? 5 : 3, borderWidth: selected || mine ? 2.5 : 2, borderColor: mine ? "#E8963F" : selected ? "#6f9a5c" : lean },
  ]}>
    {logo ? <Image source={logo} contentFit="contain" style={{ width: 44, height: 20 }} /> :
      <Text numberOfLines={1} style={styles.chipText}>{name}</Text>}
    {logo ? <Text numberOfLines={1} style={styles.caption}>{name}</Text> : null}
    {mine && <Text style={styles.mine}>You read this</Text>}
    {node.count > 1 && <Text style={[styles.count, { backgroundColor: lean }]}>×{node.count}</Text>}
  </AnimatedTouchable>;
});

export const SourcesMap = memo(function SourcesMap({ nodes, width, height, selectedId, ownId, ownImage, onSelect,
  mapScale, mapX, mapY, centerKey = "root", centerLabel = "This story", centerLogoPublisher, dots = [], covered = [],
}: {
  nodes: ArticleMapNode[]; width: number; height: number; selectedId?: number; ownId: string; ownImage?: string | null; onSelect: (node: ArticleMapNode) => void;
  centerKey?: string; centerLabel?: string; centerLogoPublisher?: string;
  dots?: Array<{ id: number; x: number; y: number }>; covered?: string[];
  mapScale: SharedValue<number>; mapX: SharedValue<number>; mapY: SharedValue<number>;
}) {
  const selected = nodes.find((node) => node.article.article_id === selectedId);
  useEffect(() => {
    // State-constant layout: the map never moves; the tapped article is highlighted in place.
    mapScale.value = withTiming(1, { duration: 200, easing: Easing.out(Easing.cubic) });
    mapX.value = withTiming(0, { duration: 200, easing: Easing.out(Easing.cubic) });
    mapY.value = withTiming(0, { duration: 200, easing: Easing.out(Easing.cubic) });
  }, [selected, width, height, mapScale, mapX, mapY]);
  const transformStyle = useAnimatedStyle(() => ({ transform: [
    { translateX: mapX.value }, { translateY: mapY.value }, { scale: mapScale.value },
  ] as const }));
  // Static ground (gradient, dots, axes, labels) stays fixed so zooming never exposes an edge.
  const toX = (lx: number) => width / 2 + (lx / 100) * width * 0.42;
  const toY = (ly: number) => height / 2 - (ly / 100) * height * 0.38;
  const ground = useMemo(() => {
    return <>
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <LinearGradient id="leanGround" x1="0%" y1="0%" x2="100%" y2="0%"><Stop offset="0" stopColor="#dfe5ec"/><Stop offset="0.5" stopColor="#f5f1e8"/><Stop offset="1" stopColor="#f1e1da"/></LinearGradient>
        <Pattern id="leanDots" width="22" height="22" patternUnits="userSpaceOnUse"><Circle cx="2" cy="2" r="1.1" fill="#d9cdb8"/></Pattern>
      </Defs>
      <Rect width={width} height={height} fill="url(#leanGround)"/><Rect width={width} height={height} fill="url(#leanDots)"/>
      <Line x1={width / 2} y1={26} x2={width / 2} y2={height - 30} stroke="#cfc1a9" strokeDasharray="4 4"/>
      <Line x1={12} y1={height / 2} x2={width - 12} y2={height / 2} stroke="#cfc1a9" strokeDasharray="4 4"/>
    </Svg>
    <Text pointerEvents="none" style={[styles.axis, { left: 12, bottom: 8, color: "#5d84bd" }]}>◂ LEFT</Text>
    <Text pointerEvents="none" style={[styles.axis, { right: 12, bottom: 8, color: "#c0695c" }]}>RIGHT ▸</Text>
    <Text pointerEvents="none" style={[styles.axis, { top: 8, alignSelf: "center", color: "#8fa97b" }]}>HARD NEWS</Text>
    <Text pointerEvents="none" style={[styles.axis, { bottom: 8, alignSelf: "center", color: "#8fa97b" }]}>OPINION</Text>
  </>;
  }, [width, height]);
  const content = useMemo(() => <>
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
      {nodes.map((node) => {
        const cx = width / 2, cy = height / 2, dx = node.x - cx, dy = node.y - cy;
        const bend = 0.16 * (dx >= 0 ? 1 : -1);
        const qx = cx + dx * 0.5 - dy * bend, qy = cy + dy * 0.5 + dx * bend;
        return <Path key={node.article.article_id} d={`M${cx} ${cy} Q${qx} ${qy} ${node.x} ${node.y}`} fill="none"
          stroke={leanColor(node.leanX)} strokeOpacity={selected && node !== selected ? 0.2 : 0.42} strokeWidth={1.4 + Math.min(node.count, 5) * 0.35}/>;
      })}
      {dots.map((d) => <Circle key={d.id} cx={toX(d.x)} cy={toY(d.y)} r={3.6} fill={leanColor(d.x)} stroke="#fff" strokeWidth={1.3} opacity={0.85}/>)}
    </Svg>
    {(() => {
      // Faded logos of outlets that did NOT cover this story, at their usual spot; skipped where a live chip sits.
      const coveredSet = new Set(covered.map((p) => outletDisplayName(p)));
      const clear = (gx: number, gy: number) => Math.hypot(gx - width / 2, gy - height / 2) > 64 &&
        nodes.every((n) => Math.abs(n.x - gx) > 62 && Math.abs(n.y - gy) > 34 || Math.abs(n.x - gx) > 62 || Math.abs(n.y - gy) > 34);
      return USUAL.filter((o) => !coveredSet.has(outletDisplayName(o.name)) && getSourceLogo(o.name) && clear(toX(o.x), toY(o.y))).slice(0, 6)
        .map((o) => <View key={o.name} pointerEvents="none" style={[styles.ghost, { left: toX(o.x) - 22, top: toY(o.y) - 13 }]}>
          <Image source={getSourceLogo(o.name)} contentFit="contain" style={{ width: 34, height: 16 }} />
        </View>);
    })()}
    <Animated.View key={centerKey} entering={FadeIn.duration(300)} pointerEvents="none" style={[styles.hub, { left: width / 2 - 50, top: height / 2 - 50 }]}>
      <View style={styles.hubHalo}><View style={styles.hubRing}><View style={styles.hubPhoto}>{ownImage ? <Image source={{ uri: ownImage }} cachePolicy="memory-disk" contentFit="cover" style={StyleSheet.absoluteFill} /> : null}</View></View></View>
      {centerLogoPublisher && getSourceLogo(centerLogoPublisher) ? <View style={styles.hubLogo}><Image source={getSourceLogo(centerLogoPublisher)} contentFit="contain" style={{ width: 30, height: 15 }} /></View> : null}
      <Text numberOfLines={1} style={styles.hubText}>{centerLabel}</Text>
    </Animated.View>
    {nodes.map((node) => <Chip key={node.article.article_id} node={node} selected={node.article.article_id === selectedId}
      mine={String(node.article.article_id) === ownId} onPress={() => onSelect(node)} />)}
  </>, [width, height, nodes, selected, selectedId, ownId, ownImage, onSelect]);
  return <>
    {ground}
    <Animated.View style={[StyleSheet.absoluteFillObject, transformStyle]}>{content}</Animated.View>
  </>;
});

const styles = StyleSheet.create({
  chip: { position: "absolute", backgroundColor: "#fff", borderRadius: 10, paddingHorizontal: 6, alignItems: "center", justifyContent: "center", zIndex: 3,
    shadowColor: "#3c301e", shadowOpacity: 0.18, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  chipText: { fontFamily: "Georgia", fontSize: 12, fontWeight: "700", color: "#2b2620" },
  caption: { position: "absolute", top: 34, width: 110, textAlign: "center", fontSize: 9.5, fontWeight: "700", color: "#7a7066" },
  mine: { position: "absolute", top: -16, width: 110, textAlign: "center", color: "#D9802E", fontSize: 9, fontWeight: "800" },
  count: { position: "absolute", top: -9, right: -10, color: "#fff", borderRadius: 9, borderWidth: 2, borderColor: "#f5f1e8", paddingHorizontal: 4, overflow: "hidden", fontSize: 9, fontWeight: "800" },
  axis: { position: "absolute", fontSize: 10, fontWeight: "800", letterSpacing: 1.6, zIndex: 1 },
  ghost: { position: "absolute", width: 44, height: 26, borderRadius: 8, backgroundColor: "#ffffff", opacity: 0.32, alignItems: "center", justifyContent: "center", zIndex: 1 },
  hub: { position: "absolute", width: 100, height: 110, alignItems: "center", justifyContent: "center", zIndex: 4 },
  hubHalo: { width: 92, height: 92, borderRadius: 46, backgroundColor: "rgba(141,174,115,0.22)", alignItems: "center", justifyContent: "center" },
  hubRing: { width: 78, height: 78, borderRadius: 39, backgroundColor: "#8DAE73", alignItems: "center", justifyContent: "center",
    shadowColor: "#3c301e", shadowOpacity: 0.25, shadowRadius: 9, shadowOffset: { width: 0, height: 4 }, elevation: 5 },
  hubPhoto: { width: 72, height: 72, borderRadius: 36, borderColor: "#fff", borderWidth: 3, backgroundColor: "#e4eedb", overflow: "hidden" },
  hubLogo: { position: "absolute", top: 4, right: 0, backgroundColor: "#fff", borderRadius: 8, borderWidth: 1, borderColor: "#e6dccb", paddingHorizontal: 4, paddingVertical: 3 },
  hubText: { position: "absolute", bottom: -2, color: "#fff", overflow: "hidden", backgroundColor: "#2b2620", borderRadius: 9, paddingHorizontal: 9, paddingVertical: 4, fontSize: 12, fontWeight: "800" },
});
