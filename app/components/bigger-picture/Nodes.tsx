import { outletDisplayName } from "../../lib/biggerPictureLayout";
import React, { memo } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Image } from "expo-image";
import Animated, { FadeOut, ZoomIn } from "react-native-reanimated";
import { getSourceLogo } from "../../lib/sourceLogos";

const colors = {
  ink: "#2E2A25",
  green: "#8DAE73",
  orange: "#D9802E",
  amber: "#E9A24A",
  cream: "#F7F3EA",
};
export type GraphNode = {
  key: string;
  kind: "outlet" | "person" | "topic" | "story";
  label: string;
  sourceKey?: string;
  x: number;
  y: number;
  article?: any;
  eid?: number;
  image?: string | null;
  salience?: number;
  count?: number;
  animationDelay?: number;
};
type NodeProps = { node: GraphNode; busy?: boolean; onPress: () => void };

export const OutletNode = memo(function OutletNode({
  node,
  busy,
  onPress,
}: NodeProps) {
  const logo = getSourceLogo(node.label);
  const width = logo
    ? 44
    : Math.min(150, Math.max(62, node.label.length * 7 + 24));
  const height = logo ? 44 : 32;
  return (
    <Animated.View
      entering={ZoomIn.delay(node.animationDelay ?? 0).duration(210)}
      exiting={FadeOut.duration(140)}
      style={[
        styles.nodePosition,
        { left: node.x - width / 2, top: node.y - height / 2, width, height },
      ]}
    >
      <TouchableOpacity
        onPress={onPress}
        style={[styles.outlet, { width, height, borderRadius: height / 2 }]}
      >
        {busy ? (
          <ActivityIndicator color={colors.orange} />
        ) : logo ? (
          <Image source={logo} contentFit="contain" style={styles.logo} />
        ) : (
          <Text numberOfLines={1} style={styles.outletText}>
            {node.label}
          </Text>
        )}
        {(node.count ?? 0) > 1 && (
          <Text style={styles.count}>×{node.count}</Text>
        )}
      </TouchableOpacity>
    </Animated.View>
  );
});

export const PersonNode = memo(function PersonNode({
  node,
  onPress,
}: NodeProps) {
  const size = Math.max(54, Math.min(70, 54 + (node.salience ?? 0) * 16));
  const initials = node.label
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
  return (
    <Animated.View
      entering={ZoomIn.delay(node.animationDelay ?? 0).duration(210)}
      exiting={FadeOut.duration(140)}
      style={[
        styles.nodePosition,
        {
          left: node.x - size / 2,
          top: node.y - size / 2,
          width: size,
          height: size + 30,
        },
      ]}
    >
      <TouchableOpacity
        onPress={onPress}
        style={[styles.personWrap, { width: size }]}
      >
        <View
          style={[
            styles.personCircle,
            { width: size, height: size, borderRadius: size / 2 },
          ]}
        >
          <Text style={styles.initials}>{initials}</Text>
        </View>
        <Text numberOfLines={1} style={styles.personName}>
          {node.label}
        </Text>
      </TouchableOpacity>
    </Animated.View>
  );
});

export const TopicPill = memo(function TopicPill({ node, onPress }: NodeProps) {
  const width = Math.min(170, Math.max(104, node.label.length * 6 + 44));
  return (
    <Animated.View
      entering={ZoomIn.delay(node.animationDelay ?? 0).duration(210)}
      exiting={FadeOut.duration(140)}
      style={[
        styles.nodePosition,
        { left: node.x - width / 2, top: node.y - 19, width, height: 38 },
      ]}
    >
      <TouchableOpacity onPress={onPress} style={[styles.topicPill, { width }]}>
        <View style={styles.topicHash}>
          <Text style={styles.hash}>#</Text>
        </View>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.78}
          style={styles.topicText}
        >
          {node.label}
        </Text>
      </TouchableOpacity>
    </Animated.View>
  );
});

export const StoryBubble = memo(function StoryBubble({
  node,
  onPress,
}: NodeProps) {
  return (
    <Animated.View
      entering={ZoomIn.delay(node.animationDelay ?? 0).duration(210)}
      exiting={FadeOut.duration(140)}
      style={[
        styles.nodePosition,
        { left: node.x - 46, top: node.y - 29, width: 92, height: 105 },
      ]}
    >
      <TouchableOpacity onPress={onPress} style={styles.storyWrap}>
        <Image
          source={node.image ? { uri: node.image } : undefined}
          cachePolicy="memory-disk"
          contentFit="cover"
          style={[styles.storyImage, node.article?.isMine && styles.mine]}
        />
        <Text numberOfLines={2} style={styles.storyTitle}>
          {node.label}
        </Text>
        <Text numberOfLines={1} style={styles.storyOutlet}>
          {node.article?.publisher ? outletDisplayName(node.article.publisher) : ""}
        </Text>
      </TouchableOpacity>
    </Animated.View>
  );
});

export const HubNode = memo(function HubNode({
  node,
  size = 84,
  label = "This story",
  logo,
}: {
  node: GraphNode;
  size?: number;
  label?: string;
  logo?: number | null;
}) {
  return (
    <Animated.View
      entering={ZoomIn.duration(240)}
      style={[
        styles.hubWrap,
        { left: node.x - size / 2, top: node.y - size / 2 },
      ]}
    >
      <View
        style={[
          styles.hub,
          { width: size, height: size, borderRadius: size / 2 },
        ]}
      >
        {logo ? (
          <Image
            source={logo}
            contentFit="contain"
            style={{ width: size - 18, height: size - 18 }}
          />
        ) : (
          <Image
            source={node.image ? { uri: node.image } : undefined}
            cachePolicy="memory-disk"
            contentFit="cover"
            style={{ width: "100%", height: "100%" }}
          />
        )}
      </View>
      <Text style={styles.hubLabel}>{label}</Text>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  nodePosition: { position: "absolute", zIndex: 3 },
  outlet: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    elevation: 3,
    shadowColor: "#44382A",
    shadowOpacity: 0.15,
    shadowRadius: 6,
  },
  logo: { width: 32, height: 32 },
  outletText: {
    maxWidth: 112,
    paddingHorizontal: 11,
    fontSize: 12,
    fontWeight: "800",
    color: colors.ink,
  },
  count: {
    position: "absolute",
    right: -7,
    top: -5,
    overflow: "hidden",
    paddingHorizontal: 5,
    borderRadius: 9,
    color: "#fff",
    backgroundColor: "#776D60",
    fontSize: 10,
    fontWeight: "800",
  },
  personWrap: { alignItems: "center" },
  personCircle: {
    backgroundColor: "#EFF4E9",
    borderColor: colors.green,
    borderWidth: 2.5,
    alignItems: "center",
    justifyContent: "center",
  },
  initials: { color: "#557445", fontWeight: "800", fontSize: 17 },
  personName: {
    marginTop: 4,
    color: colors.ink,
    fontSize: 11,
    fontWeight: "700",
    maxWidth: 98,
  },
  topicPill: {
    height: 38,
    borderRadius: 20,
    backgroundColor: "#FFF7EA",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 4,
    gap: 6,
    elevation: 2,
    shadowColor: "#55452F",
    shadowOpacity: 0.14,
    shadowRadius: 5,
  },
  topicHash: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.amber,
    alignItems: "center",
    justifyContent: "center",
  },
  hash: { color: "#fff", fontSize: 16, fontWeight: "900" },
  topicText: { flex: 1, color: "#4A3B22", fontSize: 13, fontWeight: "800" },
  storyWrap: { width: 92, alignItems: "center" },
  storyImage: {
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 3,
    borderColor: "#fff",
    backgroundColor: "#E9E1D5",
  },
  mine: { borderColor: colors.orange, borderWidth: 4 },
  storyTitle: {
    marginTop: 4,
    width: 92,
    textAlign: "center",
    color: colors.ink,
    fontSize: 10,
    fontWeight: "700",
  },
  storyOutlet: {
    width: 92,
    textAlign: "center",
    color: "#82796D",
    fontSize: 9,
  },
  hubWrap: { position: "absolute", alignItems: "center", zIndex: 4 },
  hub: {
    borderWidth: 4,
    borderColor: colors.green,
    overflow: "hidden",
    backgroundColor: "#fff",
    shadowColor: colors.green,
    shadowOpacity: 0.36,
    shadowRadius: 12,
    elevation: 6,
  },
  hubLabel: {
    marginTop: 5,
    color: "#fff",
    backgroundColor: colors.ink,
    paddingHorizontal: 10,
    paddingVertical: 4,
    overflow: "hidden",
    borderRadius: 12,
    fontSize: 11,
    fontWeight: "800",
  },
});
