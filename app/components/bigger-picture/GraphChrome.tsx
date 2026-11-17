import { articleCoordinates, outletDisplayName } from "../../lib/biggerPictureLayout";
import React, { Fragment } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Image } from "expo-image";
import Svg, { Circle, Line, Rect } from "react-native-svg";
import Animated, { FadeIn } from "react-native-reanimated";
import { GestureDetector } from "react-native-gesture-handler";

const ink = "#2E2A25";
export function GraphCanvas({
  width,
  height,
  lines,
}: {
  width: number;
  height: number;
  lines: Array<{
    key: string;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    stroke: string;
    strokeWidth: number;
    dashed?: boolean;
  }>;
}) {
  return (
    <Animated.View
      entering={FadeIn.duration(180)}
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
    >
      <Svg width={width} height={height}>
        {lines.map((line) => (
          <Line
            key={line.key}
            x1={line.x1}
            y1={line.y1}
            x2={line.x2}
            y2={line.y2}
            stroke={line.stroke}
            strokeWidth={line.strokeWidth}
            strokeDasharray={line.dashed ? "4 4" : undefined}
          />
        ))}
      </Svg>
    </Animated.View>
  );
}

export function Header({
  view,
  setView,
  onBack,
  onClose,
  top = 0,
}: {
  view: "sources" | "topics";
  setView: (v: "sources" | "topics") => void;
  onBack: () => void;
  onClose: () => void;
  top?: number;
}) {
  return (
    <View style={[styles.header, { height: 58 + top, paddingTop: top }]}>
      <TouchableOpacity onPress={onBack} hitSlop={12} style={[styles.icon, styles.headerTouch]}>
        <Text style={styles.back}>‹</Text>
      </TouchableOpacity>
      <View style={styles.segment}>
        {(["sources", "topics"] as const).map((item) => (
          <TouchableOpacity
            key={item}
            onPress={() => setView(item)}
            style={[styles.segmentButton, view === item && styles.selected]}
          >
            <Text
              style={[styles.segmentText, view === item && styles.selectedText]}
            >
              {item === "sources" ? "Sources" : "Topics"}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
      <TouchableOpacity onPress={onClose} hitSlop={12} style={[styles.icon, styles.headerTouch]}>
        <Text style={styles.close}>×</Text>
      </TouchableOpacity>
    </View>
  );
}

export function Trail({
  items,
  onRoot,
  onStep,
}: {
  items: string[];
  onRoot: () => void;
  onStep: (index: number) => void;
}) {
  return (
    <View style={styles.trail}>
      <Text
        onPress={onRoot}
        style={[styles.crumb, !items.length && styles.current]}
      >
        Story
      </Text>
      {items.map((item, index) => (
        <React.Fragment key={`${item}-${index}`}>
          <Text style={styles.separator}> › </Text>
          <Text
            onPress={() => onStep(index)}
            style={[styles.crumb, index === items.length - 1 && styles.current]}
          >
            {item}
          </Text>
        </React.Fragment>
      ))}
    </View>
  );
}

export function ArticleRow({
  article,
  onPress,
}: {
  article: any;
  onPress: () => void;
}) {
  const published = Date.parse(article.ts_pub ?? "");
  const age = Number.isFinite(published)
    ? Math.max(1, Math.floor((Date.now() - published) / 3600000))
    : null;
  const ageLabel =
    age == null ? "" : age >= 24 ? `${Math.floor(age / 24)}d` : `${age}h`;
  return (
    <TouchableOpacity style={styles.articleRow} onPress={onPress}>
      <Image
        source={article.image_url ? { uri: article.image_url } : undefined}
        cachePolicy="memory-disk"
        contentFit="cover"
        style={styles.thumb}
      />
      <View style={{ flex: 1 }}>
        <Text numberOfLines={2} style={styles.articleTitle}>
          {article.title || "Story"}
        </Text>
        <Text style={styles.meta}>
          {article.publisher ? outletDisplayName(article.publisher) : "Source"}
          {ageLabel ? ` · ${ageLabel}` : ""} · Read ›
        </Text>
      </View>
    </TouchableOpacity>
  );
}

export function Sheet({
  kicker,
  title,
  description,
  expanded,
  articles,
  onRead,
  action,
  onAction,
  onToggle,
  descriptionLabel,
  storyRoot = false,
  groups,
  onPan,
  detailArticle,
}: {
  kicker: string;
  title: string;
  description?: string;
  expanded: boolean;
  articles: any[];
  onRead: (article: any) => void;
  action?: { label: string; tint?: string };
  onAction?: () => void;
  onToggle?: () => void;
  descriptionLabel?: string;
  storyRoot?: boolean;
  groups?: string;
  onPan?: any;
  detailArticle?: any;
}) {
  return (
    <>
      <View style={styles.sheetTop}>
        {onPan ? <GestureDetector gesture={onPan}><TouchableOpacity onPress={onToggle} style={styles.grabberArea}>
          <View style={styles.grabber} />
        </TouchableOpacity></GestureDetector> : <TouchableOpacity onPress={onToggle} style={styles.grabberArea}>
          <View style={styles.grabber} />
        </TouchableOpacity>}
        <Text style={styles.kicker}>{kicker}</Text>
        <Text numberOfLines={2} style={styles.sheetTitle}>
          {title}
        </Text>
        {description ? (
          <Text numberOfLines={expanded ? 50 : 2} style={styles.description}>
            {descriptionLabel ? <Text style={styles.descriptionLabel}>{descriptionLabel.toUpperCase()}  </Text> : null}
            {description}
          </Text>
        ) : null}
        {detailArticle && expanded ? <View style={styles.detailBlock}>
          <Text style={styles.detailMeta}>{detailArticle.publisher ?? "Source"}{detailArticle.ts_pub ? ` · ${new Date(detailArticle.ts_pub).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}` : ""}</Text>
          <Text style={styles.description}>{detailArticle.meta?.summary || "Summary unavailable for this article."}</Text>
          <Text style={styles.detailHeading}>Leaning</Text>
          {detailArticle.meta?.x_explanation ? <Text style={styles.description}>{detailArticle.meta.x_explanation}</Text> : null}
          {detailArticle.meta?.y_explanation ? <Text style={styles.description}>{detailArticle.meta.y_explanation}</Text> : null}
          {!detailArticle.meta?.x_explanation && !detailArticle.meta?.y_explanation ? <Text style={styles.description}>Leaning notes are still being written for this article. The dot shows where it sits.</Text> : null}
          <View style={styles.insetMap}>
            <Svg width="100%" height="100%" viewBox="0 0 150 86">
              <Rect width="150" height="86" rx="9" fill="#efe9df" />
              <Line x1="75" y1="0" x2="75" y2="86" stroke="#bfb3a1" strokeDasharray="4 4" />
              <Line x1="0" y1="43" x2="150" y2="43" stroke="#bfb3a1" strokeDasharray="4 4" />
              <Circle cx={75 + articleCoordinates(detailArticle.x) * 0.69} cy={43 - articleCoordinates(detailArticle.y) * 0.37} r="5" fill="#D9802E" stroke="#fff" strokeWidth="2" />
            </Svg>
          </View>
        </View> : null}
        {action && (
          <TouchableOpacity
            onPress={onAction}
            style={[
              styles.action,
              action.tint === "amber" && styles.amberAction,
            ]}
          >
            <Text style={styles.actionText}>{action.label}</Text>
          </TouchableOpacity>
        )}
        {!expanded && (
          <Text style={styles.swipeHint}>↑ Swipe up for details</Text>
        )}
      </View>
      {expanded && (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingBottom: 28 }}
        >
          {storyRoot && groups ? (
            <Text style={styles.groupSummary}>{groups}</Text>
          ) : null}
          {storyRoot
            ? [
                ...articles.reduce((map, article) => {
                  const outlet = article.publisher ?? "Other sources";
                  map.set(outlet, [...(map.get(outlet) ?? []), article]);
                  return map;
                }, new Map<string, any[]>()),
              ].map(([outlet, rows]) => (
                <Fragment key={outlet}>
                  <Text style={styles.outletHeading}>{outlet}</Text>
                  {rows.map((article) => (
                    <ArticleRow
                      key={article.article_id}
                      article={article}
                      onPress={() => onRead(article)}
                    />
                  ))}
                </Fragment>
              ))
            : articles.filter((article) => article.article_id !== detailArticle?.article_id).map((article) => (
                <ArticleRow
                  key={article.article_id}
                  article={article}
                  onPress={() => onRead(article)}
                />
              ))}
        </ScrollView>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  descriptionLabel: { fontSize: 11, fontWeight: "800", letterSpacing: 0.8, color: "#6f9a57" },
  header: {
    height: 58,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    zIndex: 20,
    elevation: 20,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fff",
  },
  headerTouch: { zIndex: 22, elevation: 22 },
  back: { color: ink, fontSize: 30, marginTop: -5 },
  close: { color: ink, fontSize: 25 },
  segment: {
    flexDirection: "row",
    backgroundColor: "#EAE3D8",
    padding: 3,
    borderRadius: 18,
  },
  segmentButton: {
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: 15,
  },
  selected: {
    backgroundColor: "#fff",
    elevation: 2,
    shadowColor: "#342D25",
    shadowOpacity: 0.14,
    shadowRadius: 3,
  },
  segmentText: { color: "#7B7268", fontWeight: "700", fontSize: 14 },
  selectedText: { color: ink },
  trail: {
    position: "absolute",
    zIndex: 8,
    top: 12,
    left: 16,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: "rgba(255,255,255,.86)",
    borderRadius: 15,
  },
  crumb: { fontSize: 13, color: "#82796D" },
  current: { color: ink, fontWeight: "800" },
  separator: { color: "#A49A8D", fontSize: 13 },
  sheetTop: { paddingTop: 3, paddingBottom: 10 },
  grabberArea: {
    alignSelf: "center",
    width: 64,
    height: 25,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 7,
  },
  grabber: {
    alignSelf: "center",
    width: 38,
    height: 4,
    borderRadius: 3,
    backgroundColor: "#D7CDBF",
    marginBottom: 14,
  },
  kicker: {
    color: "#887D6E",
    fontFamily: "Georgia",
    fontSize: 11,
    letterSpacing: 1.1,
    fontWeight: "800",
  },
  sheetTitle: {
    color: ink,
    fontSize: 18,
    lineHeight: 22,
    fontWeight: "800",
    marginTop: 4,
  },
  description: { color: "#756B60", fontSize: 12, marginTop: 5, lineHeight: 17 },
  detailBlock: { paddingTop: 8 },
  detailMeta: { color: "#82796D", fontSize: 11, fontWeight: "700", marginBottom: 8 },
  detailHeading: { color: "#6f9a5c", fontFamily: "Georgia", fontWeight: "800", fontSize: 13, marginTop: 4 },
  insetMap: { width: "100%", height: 86, marginTop: 10, borderRadius: 9, overflow: "hidden" },
  swipeHint: {
    color: "#938779",
    borderWidth: 1,
    borderColor: "#E6DED2",
    alignSelf: "flex-start",
    borderRadius: 15,
    paddingHorizontal: 11,
    paddingVertical: 5,
    marginTop: 9,
    fontSize: 11,
    fontWeight: "700",
  },
  action: {
    alignSelf: "flex-start",
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 14,
    backgroundColor: ink,
    marginTop: 9,
  },
  amberAction: { backgroundColor: "#E9A24A" },
  actionText: { color: "#fff", fontWeight: "800", fontSize: 12 },
  groupSummary: {
    paddingVertical: 9,
    color: "#756B60",
    fontWeight: "700",
    fontSize: 12,
  },
  articleRow: {
    flexDirection: "row",
    gap: 12,
    alignItems: "center",
    paddingVertical: 10,
    borderTopWidth: 1,
    borderColor: "#EEE7DC",
  },
  thumb: { width: 52, height: 50, borderRadius: 8, backgroundColor: "#E9E1D5" },
  articleTitle: { fontSize: 13, lineHeight: 17, fontWeight: "700", color: ink },
  meta: { fontSize: 11, color: "#8DAE73", fontWeight: "700", marginTop: 4 },
  outletHeading: {
    color: "#756B60",
    fontFamily: "Georgia",
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.6,
    paddingTop: 12,
  },
});
