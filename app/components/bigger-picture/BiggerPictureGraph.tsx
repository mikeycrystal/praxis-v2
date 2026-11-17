import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Dimensions,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { Image } from "expo-image";
import { Gesture } from "react-native-gesture-handler";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  FadeIn,
} from "react-native-reanimated";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  BiggerPicture,
  EntityCoverage,
  loadEntity,
  searchTopicArticles,
  searchTopicDescription,
  StoryArticle,
  loadArticleDetails,
  storyRelevance,
  shortPersonName,
} from "../../lib/biggerPicture";
import { articleCoordinates, layoutStoryArticles, outletDisplayName } from "../../lib/biggerPictureLayout";
// Web-preview-only switch for the ring mockup (?ring=1); native always uses the lean map until decided.
const RING_PREVIEW = typeof window !== "undefined" && typeof window.location?.search === "string" && window.location.search.includes("ring=1");
import { trackEvent } from "../../lib/analytics";
import { useNewsPreferences } from "../../context/NewsPreferencesContext";
import {
  DEFAULT_GRAPH_POSITION,
  DEFAULT_GRAPH_RADIUS,
} from "../../lib/newsPreferences";
import {
  GraphNode,
  HubNode,
  OutletNode,
  PersonNode,
  StoryBubble,
  TopicPill,
} from "./Nodes";
import { getSourceLogo } from "../../lib/sourceLogos";
import { GraphCanvas, Header, Sheet, Trail } from "./GraphChrome";
import { SourcesMap } from "./SourcesMap";

const COLORS = {
  bg: "#F7F3EA",
  ink: "#2E2A25",
  green: "#8DAE73",
  orange: "#D9802E",
  amber: "#E2B77A",
  line: "#C9BDA9",
};
type ViewKind = "sources" | "topics";

export function BiggerPictureGraph({
  story,
  articleId,
  onClose,
}: {
  story: BiggerPicture;
  articleId: string;
  onClose: () => void;
}) {
  const { applyQueryPreferences } = useNewsPreferences();
  const insets = useSafeAreaInsets();
  const [view, setView] = useState<ViewKind>("sources");
  const [trail, setTrail] = useState<GraphNode[]>([]);
  const [active, setActive] = useState<GraphNode | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [flightNode, setFlightNode] = useState<GraphNode | null>(null);
  const [notice, setNotice] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [detail, setDetail] = useState<EntityCoverage | null>(null);
  const [topicStories, setTopicStories] = useState<StoryArticle[]>([]);
  const [topicCount, setTopicCount] = useState(0);
  const [topicDescription, setTopicDescription] = useState("");
  const [related, setRelated] = useState<string[]>([]);
  const [added, setAdded] = useState(false);
  const [articleDetails, setArticleDetails] = useState<StoryArticle[]>([]);
  const { width, height } = Dimensions.get("window");
  const mapHeight = Math.max(330, height - insets.top - 58 - 174);
  const sheetHeight = useSharedValue(170);
  const panStartHeight = useSharedValue(170);
  const flightX = useSharedValue(0);
  const flightY = useSharedValue(0);
  const mapScale = useSharedValue(1);
  const mapX = useSharedValue(0);
  const mapY = useSharedValue(0);
  const flightStyle = useAnimatedStyle(() => ({
    left: flightX.value,
    top: flightY.value,
  }));

  const toggleSheet = useCallback(() => {
    const next = expanded ? 170 : height * 0.72;
    sheetHeight.value = withSpring(next, { damping: 24, stiffness: 210 });
    setExpanded(!expanded);
  }, [expanded, height, sheetHeight]);
  const pan = Gesture.Pan().activeOffsetY([-10, 10])
    .onStart(() => {
      panStartHeight.value = sheetHeight.value;
    })
    .onUpdate((event) => {
      sheetHeight.value = Math.max(
        160,
        Math.min(height * 0.72, panStartHeight.value - event.translationY),
      );
    })
    .onEnd((event) => {
      const open = event.velocityY < -350 || sheetHeight.value > height * 0.43;
      sheetHeight.value = withSpring(open ? height * 0.72 : 170, {
        damping: 24,
        stiffness: 210,
        velocity: -event.velocityY,
      });
      runOnJS(setExpanded)(open);
    });
  const sheetGestureStyle = useAnimatedStyle(() => ({
    height: sheetHeight.value,
  }));

  const rootHub: GraphNode = useMemo(() => {
    const own = story.articles.find(
      (article) => String(article.article_id) === articleId,
    );
    return {
      key: "hub",
      kind: "story",
      label: "This story",
      article: own,
      image: own?.image_url ?? story.image,
      x: width / 2,
      y: mapHeight * 0.53,
    };
  }, [story, articleId, width, mapHeight]);

  useEffect(() => {
    let current = true;
    // Each outlet is represented by its most on-story headline, newest breaking ties.
    const { score } = storyRelevance(story.articles, story.entities.map((e) => e.name));
    const ordered = [...story.articles].sort((a, b) =>
      score(b.title).value - score(a.title).value || Date.parse(b.ts_pub ?? "") - Date.parse(a.ts_pub ?? ""));
    const first = new Set<string>();
    const firstByOutlet = ordered.filter((article) => {
      const key = article.publisher?.toLowerCase() ?? String(article.article_id);
      if (first.has(key)) return false;
      first.add(key);
      return true;
    });
    // Ring = the 12 outlets that covered this story most (keeps big right- and left-leaning voices in),
    // each shown by its best headline. The root article is fetched too (for the center) but takes no slot.
    const outletKey = (a: StoryArticle) => a.publisher?.toLowerCase() ?? String(a.article_id);
    const counts = new Map<string, number>();
    for (const a of story.articles) counts.set(outletKey(a), (counts.get(outletKey(a)) ?? 0) + 1);
    const root = story.articles.find((a) => String(a.article_id) === articleId);
    const ranked = firstByOutlet.filter((a) => a !== root).sort((a, b) =>
      (counts.get(outletKey(b)) ?? 0) - (counts.get(outletKey(a)) ?? 0) || score(b.title).value - score(a.title).value);
    const candidates = [...ranked.slice(0, 12), ...(root ? [root] : [])];
    void Promise.all(candidates.map((article) => loadArticleDetails(article.article_id).catch(() => article)))
      .then((values) => { if (current) setArticleDetails(values); });
    return () => { current = false; };
  }, [story, articleId]);

  const hopCenter = RING_PREVIEW && active?.kind === "story" && active.key.startsWith("article-node-") ? active.article : undefined;
  const rootArticle = useMemo(
    () => articleDetails.find((a) => String(a.article_id) === articleId) ?? story.articles.find((a) => String(a.article_id) === articleId),
    [articleDetails, story.articles, articleId],
  );
  // One small dot per article at its exact lean spot (detail rows first; list rows when they carry x/y).
  const storyDots = useMemo(() => {
    const byId = new Map<number, { id: number; x: number; y: number }>();
    for (const a of [...story.articles, ...articleDetails]) {
      if (typeof a.x === "number" && typeof a.y === "number") byId.set(a.article_id, { id: a.article_id, x: articleCoordinates(a.x), y: articleCoordinates(a.y) });
    }
    return [...byId.values()];
  }, [story.articles, articleDetails]);
  const sourceLayout = useMemo(
    () => layoutStoryArticles(articleDetails.length ? articleDetails : story.articles, width, mapHeight, undefined, story.articles, RING_PREVIEW ? "ring" : "map",
      { center: hopCenter, root: rootArticle }),
    [articleDetails, story.articles, width, mapHeight, hopCenter?.article_id, rootArticle],
  );

  const nodes = useMemo<GraphNode[]>(() => {
    const center = active
      ? { x: width / 2, y: mapHeight * 0.5 }
      : { x: rootHub.x, y: rootHub.y };
    if (active?.kind === "story" && active.key.startsWith("article-node-")) {
      return sourceLayout.filter((item) => item.article.article_id !== active.article?.article_id).map((item) => ({
        key: `article-node-${item.article.article_id}`, kind: "story", label: outletDisplayName(item.article.publisher ?? "Source"),
        article: item.article, image: item.article.image_url, x: item.x, y: item.y, count: 1,
      }));
    }
    if (active?.kind === "outlet") {
      return (story.outletArticles[active.sourceKey ?? active.label] ?? [])
        .slice(0, 8)
        .map((article, i, all) => ({
          key: `outlet-story-${article.article_id}`,
          kind: "story",
          label: article.title,
          article,
          image: article.image_url,
          x:
            center.x +
            Math.cos((i / Math.max(1, all.length)) * Math.PI * 2) * 104,
          y:
            center.y +
            Math.sin((i / Math.max(1, all.length)) * Math.PI * 2) * 100,
        }));
    }
    if (active?.kind === "person" && detail) {
      return detail.co_entities
        .slice(0, 5)
        .map((entity, i, all) => ({
          key: `co-${entity.entity_id}`,
          kind: "person",
          label: entity.name,
          eid: entity.entity_id,
          salience: entity.salience,
          x:
            center.x +
            Math.cos(
              (i / Math.max(all.length, 1)) * Math.PI * 2 - Math.PI / 2,
            ) *
              120,
          y:
            center.y +
            Math.sin(
              (i / Math.max(all.length, 1)) * Math.PI * 2 - Math.PI / 2,
            ) *
              112,
        }));
    }
    if (active?.kind === "topic") {
      const storyPositions = [
        { x: center.x, y: center.y - 172 },
        { x: center.x + 126, y: center.y - 30 },
        { x: center.x + 78, y: center.y + 145 },
        { x: center.x - 78, y: center.y + 145 },
        { x: center.x - 126, y: center.y - 30 },
      ];
      const stories = topicStories
        .slice(0, 5)
        .map((article, i) => ({
          key: `topic-story-${article.article_id}`,
          kind: "story" as const,
          label: article.title,
          article: {
            ...article,
            isMine: String(article.article_id) === articleId,
          },
          image: article.image_url,
          animationDelay: i * 30,
          x: storyPositions[i].x,
          y: storyPositions[i].y,
        }));
      const topics = related.map((label, i) => ({
        key: `related-${i}`,
        kind: "topic" as const,
        label,
        animationDelay: (i + 5) * 30,
        x: center.x + (i === 0 ? -90 : 90),
        y: mapHeight - 33,
      }));
      return [...stories, ...topics];
    }
    if (view === "topics") {
      const people: GraphNode[] = story.entities
        .filter((entity) => story.people.includes(entity.name))
        .slice(0, 3)
        .map((entity, i, all) => ({
          key: `person-${entity.entity_id}`,
          kind: "person",
          label: entity.name,
          eid: entity.entity_id,
          salience: entity.salience,
          animationDelay: i * 30,
          x: width / 2 + (i - (all.length - 1) / 2) * 108,
          y: mapHeight * 0.24,
        }));
      const topics: GraphNode[] = story.topics
        .slice(0, 3)
        .map((label, i, all) => ({
          key: `topic-${i}`,
          kind: "topic",
          label,
          animationDelay: (i + people.length) * 30,
          x:
            all.length === 3
              ? i === 0
                ? width * 0.24
                : i === 1
                  ? width * 0.76
                  : width / 2
              : width / 2 + (i - (all.length - 1) / 2) * 95,
          y: all.length === 3 && i === 2 ? mapHeight * 0.84 : mapHeight * 0.68,
        }));
      return [rootHub, ...people, ...topics];
    }
    return [rootHub, ...sourceLayout.map(({ article, x, y }) => ({
      key: `article-node-${article.article_id}`, kind: "story" as const,
      label: outletDisplayName(article.publisher ?? "Source"), article,
      image: article.image_url, x, y,
    }))];
  }, [
    active,
    detail,
    story,
    view,
    topicStories,
    related,
    width,
    mapHeight,
    rootHub,
    articleId,
    sourceLayout,
  ]);

  const focused = active
    ? { ...active, x: width / 2, y: mapHeight / 2 }
    : rootHub;
  const edges = nodes
    .filter((node) => node.key !== focused.key)
    .map((node, index) => ({
      ...node,
      animationDelay: node.animationDelay ?? index * 30,
    }));
  const articles =
    active?.kind === "outlet"
      ? (story.outletArticles[active.sourceKey ?? active.label] ?? [])
      : active?.kind === "person"
        ? (detail?.articles ?? [])
        : active?.kind === "topic"
          ? topicStories
          : active?.kind === "story" && active.key.startsWith("article-node-")
            ? (active.article ? [active.article] : [])
          : story.articles;
  const personDisplayName = active?.kind === "person" ? active.label : "";
  const title =
    active?.kind === "person"
      ? personDisplayName
      : active?.kind === "story" && active.key.startsWith("article-node-")
        ? (active.article?.title ?? "Story")
      : active?.kind === "outlet"
        ? (articles[0]?.title ?? outletDisplayName(active.label))
        : active?.kind === "topic"
          ? active.label
          : (rootHub.article?.title ?? "Story");
  const kicker =
    active?.kind === "topic"
      ? `TOPIC · ${topicCount} ARTICLES THIS WEEK`
      : active?.kind === "person"
        ? "PERSON"
        : active?.kind === "outlet"
          ? `${outletDisplayName(active.label).toUpperCase()} · ${articles.length} ARTICLES ON THIS STORY`
          : active?.kind === "story" && active.key.startsWith("article-node-")
            ? `${active.article?.publisher ?? "SOURCE"} · ARTICLE ON THIS STORY`
          : `STORY · ${story.articles.length} ARTICLES · ${story.outlets.length} OUTLETS`;
  // Root sheet: "What happened" = the story article's own summary (as on the web version).
  const rootDescription = active?.kind === "outlet" ? "" : (rootArticle?.meta?.summary || undefined);

  const reset = useCallback(
    (nextView = view) => {
      setActive(null);
      setTrail([]);
      setDetail(null);
      setExpanded(false);
      setView(nextView);
    },
    [view],
  );
  const goRoot = useCallback(() => {
    setActive(null);
    setTrail([]);
    setDetail(null);
  }, []);
  const openArticle = useCallback((article: StoryArticle) => {
    void trackEvent("bigger_picture_read", {
      article_id: String(article.article_id),
    });
    router.push({
      pathname: "/article/[id]",
      params: {
        id: String(article.article_id),
        title: article.title,
        lede: article.meta?.summary ?? "",
        image_url: article.image_url ?? "",
        url: article.url ?? "",
        publisher_name: article.publisher ?? "",
        ts_pub: article.ts_pub ?? "",
        source_context: "bigger-picture",
        x: article.x == null ? "" : String(article.x),
        y: article.y == null ? "" : String(article.y),
        category: "",
        topics: "[]",
        x_explanation: article.meta?.x_explanation ?? "",
        y_explanation: article.meta?.y_explanation ?? "",
      },
    });
  }, []);

  const tap = useCallback(
    async (node: GraphNode) => {
      if (node.kind === "story" && node.article && !(view === "sources" && node.key.startsWith("article-node-"))) {
        openArticle(node.article);
        return;
      }
      void trackEvent("bigger_picture_tap", { kind: node.kind });
      const flightSize = node.kind === "topic" ? 72 : 62;
      setFlightNode(node);
      flightX.value = node.x - flightSize / 2;
      flightY.value = node.y - flightSize / 2;
      flightX.value = withTiming(width / 2 - flightSize / 2, {
        duration: 380,
        easing: Easing.out(Easing.cubic),
      });
      flightY.value = withTiming(mapHeight / 2 - flightSize / 2, {
        duration: 380,
        easing: Easing.out(Easing.cubic),
      });
      setBusyKey(node.key);
      setNotice("");
      const nextTrail = [...trail, node];
      try {
        if (node.kind === "person" && node.eid) {
          const payload = await loadEntity(node.eid);
          setDetail(payload);
          setActive(node);
          setTrail(nextTrail);
        } else if (node.kind === "outlet") {
          setActive(node);
          setTrail(nextTrail);
          setDetail(null);
        } else if (node.kind === "topic") {
          const [result, descriptionResult] = await Promise.all([
            searchTopicArticles(node.label),
            searchTopicDescription(node.label),
          ]);
          const raw = Array.isArray(result)
            ? result
            : (result.articles ?? result.results ?? []);
          const cutoff = Date.now() - 7 * 86400000;
          const seen = new Set<string>();
          const clean: StoryArticle[] = raw
            .filter((article: any) => {
              const published = Date.parse(article.ts_pub ?? "");
              if (!Number.isFinite(published) || published < cutoff)
                return false;
              const key = String(article.title ?? "")
                .toLowerCase()
                .replace(/[^a-z0-9]/g, "")
                .slice(0, 60);
              if (!key || seen.has(key)) return false;
              seen.add(key);
              return true;
            })
            .map((article: any) => ({
              article_id: Number(article.article_id ?? article.id),
              title: article.title ?? "",
              publisher: article.publisher ?? article.publisher_name ?? null,
              image_url: article.image_url ?? null,
              ts_pub: article.ts_pub ?? null,
              x: article.x ?? null,
              y: article.y ?? null,
              url: article.url ?? null,
            }));
          const options = Array.isArray(descriptionResult)
            ? descriptionResult
            : (descriptionResult.topics ?? descriptionResult.results ?? []);
          const match = options.find(
            (item: any) =>
              String(item.name ?? item.topic ?? "").toLowerCase() ===
              node.label.toLowerCase(),
          );
          setTopicStories(clean);
          setTopicCount(clean.length);
          setTopicDescription(match?.description ?? "");
          setRelated(
            story.topics.filter((topic) => topic !== node.label).slice(0, 2),
          );
          setActive(node);
          setTrail(nextTrail);
          setDetail(null);
        }
      } catch {
        setNotice("Couldn't load");
        setTimeout(() => setNotice(""), 2200);
      } finally {
        await new Promise((resolve) => setTimeout(resolve, 380));
        setBusyKey(null);
        setFlightNode(null);
      }
    },
    [trail, width, mapHeight, flightX, flightY, story, openArticle, view],
  );

  const back = useCallback(() => {
    if (active?.kind === "story" && active.key.startsWith("article-node-")) {
      const next = RING_PREVIEW ? trail.slice(0, -1) : [];
      setActive(next.at(-1) ?? null);
      setTrail(next);
      setExpanded(false);
      return;
    }
    if (!trail.length) {
      onClose();
      return;
    }
    const next = trail.slice(0, -1);
    setTrail(next);
    setActive(next.at(-1) ?? null);
    setDetail(null);
  }, [trail, onClose, active]);
  const setSegment = useCallback(
    (next: ViewKind) => {
      reset(next);
      void trackEvent("bigger_picture_toggle", { view: next });
    },
    [reset],
  );
  const addTopic = useCallback(() => {
    if (!active || active.kind !== "topic") return;
    applyQueryPreferences({
      activeQuery: { topics: [active.label], promptTerms: [] },
      recommendationRequest: {
        prompt: "",
        topics: [active.label],
        position: DEFAULT_GRAPH_POSITION,
        radius: DEFAULT_GRAPH_RADIUS,
      },
    });
    setAdded(true);
    void trackEvent("bigger_picture_add_topic", { topic: active.label });
  }, [active, applyQueryPreferences]);
  const selectSourceArticle = useCallback((placed: (typeof sourceLayout)[number]) => {
    const node: GraphNode = { key: `article-node-${placed.article.article_id}`, kind: "story", label: outletDisplayName(placed.article.publisher ?? "Source"), article: placed.article, x: placed.x, y: placed.y };
    setActive(node);
    // Ring preview: endless hopping, each tap adds a step to the trail.
    setTrail((current) => RING_PREVIEW ? [...current, node].slice(-6) : [node]);
    setExpanded(false);
    void loadArticleDetails(placed.article.article_id).then((article) => {
      setActive((current) => current?.article?.article_id === article.article_id ? { ...current, article } : current);
    }).catch(() => undefined);
    void trackEvent("bigger_picture_tap", { kind: "article" });
  }, []);

  return (
    <View style={styles.root}>
      <Header
        view={view}
        setView={setSegment}
        onBack={back}
        onClose={onClose}
        top={insets.top}
      />
      <Animated.View
        key={view}
        entering={FadeIn.duration(200)}
        style={[styles.map, { height: mapHeight }]}
      >
        <Trail
          items={trail.map((node) => node.label)}
          onRoot={goRoot}
          onStep={(index) => {
            const next = trail.slice(0, index + 1);
            setTrail(next);
            setActive(next.at(-1) ?? null);
          }}
        />
        {view === "sources" ? <SourcesMap
          nodes={sourceLayout}
          width={width}
          height={mapHeight}
          selectedId={!RING_PREVIEW && active?.kind === "story" && active.key.startsWith("article-node-") ? active.article?.article_id : undefined}
          ownId={articleId}
          ownImage={hopCenter ? hopCenter.image_url ?? rootHub.image : rootHub.image}
          centerKey={hopCenter ? String(hopCenter.article_id) : "root"}
          centerLabel={hopCenter ? outletDisplayName(hopCenter.publisher ?? "Source") : "This story"}
          centerLogoPublisher={hopCenter?.publisher ?? undefined}
          dots={storyDots}
          covered={story.outlets}
          onSelect={selectSourceArticle}
          mapScale={mapScale}
          mapX={mapX}
          mapY={mapY}
        /> : <GraphCanvas
          key={active?.key ?? view}
          width={width}
          height={mapHeight}
          lines={edges.map((node) => ({
            key: node.key,
            x1: focused.x,
            y1: focused.y,
            x2: node.x,
            y2: node.y,
            stroke:
              active?.kind === "topic"
                ? node.kind === "topic"
                  ? COLORS.amber
                  : node.article?.isMine
                    ? COLORS.orange
                    : COLORS.amber
                : active?.kind === "outlet"
                  ? String(node.article?.article_id) === articleId
                    ? COLORS.orange
                    : COLORS.line
                  : node.kind === "person"
                    ? "#AFA99E"
                    : node.kind === "topic"
                      ? COLORS.amber
                      : node.kind === "story"
                        ? COLORS.orange
                        : COLORS.line,
            strokeWidth:
              active?.kind === "topic"
                ? node.article?.isMine
                  ? 3
                  : 2
                : active?.kind === "outlet"
                  ? String(node.article?.article_id) === articleId
                    ? 3
                    : 1.5
                  : node.kind === "person"
                    ? 2.5
                    : node.kind === "topic"
                      ? 2
                      : node.kind === "story"
                        ? 2.5
                        : 1.5,
            dashed: active?.kind === "topic" && node.kind === "topic",
          }))}
        />}
        {!active && view === "sources" && false && <HubNode node={rootHub} />}
        {!active && view === "topics" && <HubNode node={rootHub} />}
        {view === "topics" && active?.kind === "topic" && (
          <View
            style={[
              styles.topicHub,
              { left: width / 2 - 56, top: mapHeight * 0.48 - 56 },
            ]}
          >
            <Image
              source={
                topicStories[0]?.image_url
                  ? { uri: topicStories[0].image_url }
                  : undefined
              }
              cachePolicy="memory-disk"
              contentFit="cover"
              style={StyleSheet.absoluteFill}
            />
            <Text style={styles.topicPhotoHash}>#</Text>
            <Text numberOfLines={1} style={styles.topicHubLabel}>
              {active.label}
            </Text>
          </View>
        )}
        {view === "topics" && active?.kind === "person" && (
          <PersonNode
            node={{ ...active, x: width / 2, y: mapHeight / 2 }}
            onPress={() => undefined}
          />
        )}
        {view === "topics" && active && active.kind !== "topic" && active.kind !== "person" && (
          <HubNode
            node={{
              ...active,
              x: width / 2,
              y: mapHeight / 2,
              image: undefined,
            }}
            size={64}
            logo={active.kind === "outlet" ? getSourceLogo(active.label) : null}
            label={active.label}
          />
        )}
        {view === "topics" && edges.map((node) => {
          const onPress = () => void tap(node);
          if (node.kind === "outlet")
            return (
              <OutletNode
                key={node.key}
                node={node}
                busy={busyKey === node.key}
                onPress={onPress}
              />
            );
          if (node.kind === "person")
            return <PersonNode key={node.key} node={node} onPress={onPress} />;
          if (node.kind === "topic")
            return <TopicPill key={node.key} node={node} onPress={onPress} />;
          return <StoryBubble key={node.key} node={node} onPress={onPress} />;
        })}
        {view === "topics" && flightNode && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.flight,
              flightStyle,
              {
                width: flightNode.kind === "topic" ? 72 : 62,
                height: flightNode.kind === "topic" ? 72 : 62,
                borderRadius: flightNode.kind === "topic" ? 22 : 31,
              },
            ]}
          >
            {flightNode.image ? (
              <Image
                source={{ uri: flightNode.image }}
                cachePolicy="memory-disk"
                contentFit="cover"
                style={StyleSheet.absoluteFill}
              />
            ) : flightNode.kind === "outlet" &&
              getSourceLogo(flightNode.label) ? (
              <Image
                source={getSourceLogo(flightNode.label)!}
                contentFit="contain"
                style={{ width: 42, height: 42 }}
              />
            ) : flightNode.kind === "person" ? (
              <Text style={styles.flightInitials}>
                {flightNode.label
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((part) => part[0])
                  .join("")
                  .toUpperCase()}
              </Text>
            ) : (
              <ActivityIndicator color={COLORS.orange} />
            )}
          </Animated.View>
        )}
        {notice ? <Text style={styles.toast}>{notice}</Text> : null}
      </Animated.View>
        <Animated.View style={[styles.sheet, sheetGestureStyle]}>
          <Sheet
            kicker={kicker}
            title={title}
            description={
              active?.kind === "topic"
                ? topicDescription
                : active?.kind === "person"
                  ? (detail?.description ?? undefined)
                  : active?.kind === "story" && active.key.startsWith("article-node-")
                    ? undefined
                  : rootDescription
            }
            descriptionLabel={!active ? "What happened" : undefined}
            expanded={expanded}
            articles={articles}
            onRead={openArticle}
            action={
              active?.kind === "topic"
                ? {
                    label: added ? "Added ✓" : "+ Add to my feed",
                    tint: "amber",
                  }
                : active?.kind === "outlet"
                  ? { label: articles.length > 1 ? "Read ›" : "Read article ›" }
                  : active?.kind === "story" && active.key.startsWith("article-node-")
                    ? { label: "Read ›" }
                  : !active
                    ? { label: "Read your article ›" }
                    : undefined
            }
            onAction={
              active?.kind === "topic"
                ? addTopic
                : !active
                  ? () => rootHub.article && openArticle(rootHub.article)
                  : () => articles[0] && openArticle(articles[0])
            }
            onToggle={toggleSheet}
            onPan={pan}
            storyRoot={!active}
            groups={`${story.articles.length} articles from ${story.outlets.length} outlets`}
            detailArticle={active?.kind === "story" && active.key.startsWith("article-node-") ? active.article : undefined}
          />
        </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  map: { position: "relative", overflow: "hidden" },
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "#FFFDFA",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 4,
    elevation: 12,
    shadowColor: "#382F24",
    shadowOpacity: 0.13,
    shadowRadius: 10,
    zIndex: 9,
  },
  topicHub: {
    position: "absolute",
    width: 112,
    height: 112,
    borderRadius: 30,
    borderWidth: 4,
    borderColor: COLORS.amber,
    backgroundColor: "#E8DED0",
    zIndex: 4,
    shadowColor: COLORS.amber,
    shadowOpacity: 0.45,
    shadowRadius: 14,
    elevation: 7,
    alignItems: "flex-end",
    justifyContent: "flex-end",
    padding: 5,
    overflow: "hidden",
  },
  topicHubLabel: {
    position: "absolute",
    top: 120,
    color: "#fff",
    backgroundColor: COLORS.ink,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 13,
    fontSize: 11,
    fontWeight: "800",
    maxWidth: 170,
  },
  topicPhotoHash: {
    color: "#fff",
    backgroundColor: COLORS.amber,
    width: 30,
    height: 30,
    lineHeight: 29,
    textAlign: "center",
    overflow: "hidden",
    borderRadius: 15,
    fontSize: 20,
    fontWeight: "900",
  },
  flight: {
    position: "absolute",
    zIndex: 8,
    borderWidth: 3,
    borderColor: COLORS.green,
    backgroundColor: "#fff",
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    elevation: 6,
    shadowColor: COLORS.green,
    shadowOpacity: 0.3,
    shadowRadius: 12,
  },
  flightInitials: { color: "#557445", fontSize: 18, fontWeight: "800" },
  toast: {
    position: "absolute",
    top: 48,
    alignSelf: "center",
    color: "#fff",
    backgroundColor: "#463E34",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 14,
  },
});
