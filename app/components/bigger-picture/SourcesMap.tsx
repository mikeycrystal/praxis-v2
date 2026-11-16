import React, { memo, useEffect, useMemo } from "react";
import { Text, TouchableOpacity, View, StyleSheet } from "react-native";
import { Image } from "expo-image";
import Animated, { Easing, useAnimatedStyle, withTiming, type SharedValue } from "react-native-reanimated";
import Svg, { Circle, Defs, LinearGradient, Line, Pattern, Rect, Stop } from "react-native-svg";
import type { ArticleMapNode } from "../../lib/biggerPictureLayout";
import { outletDisplayName } from "../../lib/biggerPictureLayout";
import { getSourceLogo } from "../../lib/sourceLogos";

const Chip = memo(function Chip({ node, selected, mine, onPress }: {
  node: ArticleMapNode; selected: boolean; mine: boolean; onPress: () => void;
}) {
  const lean = node.leanX < -25 ? "#4f7cc9" : node.leanX > 25 ? "#c9584f" : "#8f877c";
  const logo = getSourceLogo(node.article.publisher ?? "");
  return <TouchableOpacity onPress={onPress} activeOpacity={0.82} style={[
    styles.chip, { left: node.x - (selected ? (logo ? 46 : 75) : node.width / 2), top: node.y - (selected ? 26 : 16),
      width: selected ? (logo ? 92 : 150) : node.width, height: selected ? 52 : 32,
      zIndex: selected ? 5 : 3, borderWidth: selected ? 3 : 2, borderColor: mine ? "#D9802E" : selected ? "#6f9a5c" : lean,
    },
    selected && styles.selectedShadow,
  ]}>
    {logo ? <Image source={logo} contentFit="contain" style={{ width: selected ? 58 : 58, height: selected ? 30 : 20 }} /> :
      <Text numberOfLines={1} style={[styles.chipText, selected && { fontSize: 16 }]}>{outletDisplayName(node.article.publisher ?? "Source")}</Text>}
    {mine && <Text style={styles.mine}>You read this</Text>}
    {node.count > 1 && <Text style={styles.count}>×{node.count}</Text>}
  </TouchableOpacity>;
});

export const SourcesMap = memo(function SourcesMap({ nodes, width, height, selectedId, ownId, ownImage, onSelect,
  mapScale, mapX, mapY,
}: {
  nodes: ArticleMapNode[]; width: number; height: number; selectedId?: number; ownId: string; ownImage?: string | null; onSelect: (node: ArticleMapNode) => void;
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
  const ground = useMemo(() => <>
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <LinearGradient id="leanGround" x1="0%" y1="0%" x2="100%" y2="0%"><Stop offset="0" stopColor="#dde3ea"/><Stop offset="0.5" stopColor="#efe9df"/><Stop offset="1" stopColor="#f0dfd8"/></LinearGradient>
        <Pattern id="leanDots" width="22" height="22" patternUnits="userSpaceOnUse"><Circle cx="2" cy="2" r="1.3" fill="#c9bfb0"/></Pattern>
      </Defs>
      <Rect width={width} height={height} fill="url(#leanGround)"/><Rect width={width} height={height} fill="url(#leanDots)"/>
      <Line x1={width / 2} y1={0} x2={width / 2} y2={height} stroke="#bfb3a1" strokeDasharray="5 5"/>
      <Line x1={0} y1={height / 2} x2={width} y2={height / 2} stroke="#bfb3a1" strokeDasharray="5 5"/>
    </Svg>
    <Text pointerEvents="none" style={[styles.axis, { left: 12, top: height / 2 - 8, color: "#4f7cc9" }]}>◂ LEFT</Text>
    <Text pointerEvents="none" style={[styles.axis, { right: 12, top: height / 2 - 8, color: "#c9584f" }]}>RIGHT ▸</Text>
    <Text pointerEvents="none" style={[styles.axis, { top: 8, alignSelf: "center", color: "#6f9a5c" }]}>▴ HARD NEWS</Text>
    <Text pointerEvents="none" style={[styles.axis, { bottom: 8, alignSelf: "center", color: "#6f9a5c" }]}>OPINION ▾</Text>
  </>, [width, height]);
  const content = useMemo(() => <>
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
      {nodes.map((node) => <Line key={node.article.article_id} x1={width/2} y1={height/2} x2={node.x} y2={node.y}
        stroke={node.leanX < -25 ? "#7d9fd6" : node.leanX > 25 ? "#d58a84" : "#b9ad9b"}
        strokeOpacity={selected && node !== selected ? 0.35 : 1}
        strokeWidth={1 + node.count * 0.6} strokeDasharray="4 4"/>)}
    </Svg>
    <View pointerEvents="none" style={[styles.hub, { left: width / 2 - 46, top: height / 2 - 50 }]}>
      <View style={styles.hubPhoto}>{ownImage ? <Image source={{ uri: ownImage }} cachePolicy="memory-disk" contentFit="cover" style={StyleSheet.absoluteFill} /> : null}</View>
      <Text style={styles.hubText}>This story</Text>
    </View>
    {nodes.map((node) => <Chip key={node.article.article_id} node={node} selected={node.article.article_id === selectedId}
      mine={String(node.article.article_id) === ownId} onPress={() => onSelect(node)} />)}
  </>, [width, height, nodes, selected, selectedId, ownId, ownImage, onSelect]);
  return <>
    {ground}
    <Animated.View style={[StyleSheet.absoluteFillObject, transformStyle]}>{content}</Animated.View>
  </>;
});

const styles = StyleSheet.create({
  chip: { position: "absolute", backgroundColor: "#fff", borderRadius: 10, paddingHorizontal: 8, alignItems: "center", justifyContent: "center", zIndex: 3 },
  selectedShadow: { shadowColor: "#6f9a5c", shadowOpacity: 0.25, shadowRadius: 9 },
  chipText: { fontFamily: "Georgia", fontSize: 13, fontWeight: "700", color: "#2e2a25" },
  mine: { position: "absolute", top: -16, color: "#D9802E", fontSize: 9, fontWeight: "800" },
  count: { position: "absolute", top: -9, right: -9, color: "#fff", backgroundColor: "#6b645b", borderRadius: 10, borderWidth: 2, borderColor: "#fff", paddingHorizontal: 4, overflow: "hidden", fontSize: 9, fontWeight: "800" },
  axis: { position: "absolute", fontSize: 12, fontWeight: "800", letterSpacing: 1.6, zIndex: 1 },
  hub: { position: "absolute", width: 92, height: 104, alignItems: "center", justifyContent: "center" },
  hubPhoto: { width: 84, height: 84, borderRadius: 42, borderColor: "#8DAE73", borderWidth: 4, alignItems: "center", justifyContent: "center", backgroundColor: "#fff", overflow: "hidden" },
  hubText: { position: "absolute", bottom: -3, color: "#fff", overflow: "hidden", backgroundColor: "#2E2A25", borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5, fontWeight: "800" },
});
