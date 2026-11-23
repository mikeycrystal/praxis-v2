import type { StoryArticle } from "./biggerPicture";
import { getSourceLogo } from "./sourceLogos";

type OutletSpot = { name: string; x: number; y: number; logo?: string; aliases: string[] };

export const OUTLET_SPOTS: OutletSpot[] = [
  { name: "Reuters", x: 0, y: 76, logo: "reuters", aliases: ["Reuters"] },
  { name: "AP", x: 6, y: 72, logo: "ap", aliases: ["Apnews", "Associated Press", "AP"] },
  { name: "BBC", x: -2, y: 64, logo: "bbc", aliases: ["The Bbc", "BBC", "BBC News"] },
  { name: "NYT", x: -14, y: 50, logo: "nyt", aliases: ["The New York Times", "New York Times"] },
  { name: "Politico", x: -2, y: 44, logo: "politico", aliases: ["Politico"] },
  { name: "WSJ", x: 22, y: 42, logo: "wsj", aliases: ["Wall Street Journal"] },
  { name: "CNN", x: -18, y: 34, logo: "cnn", aliases: ["Cnn", "CNN"] },
  { name: "Fox News", x: 50, y: 28, logo: "fox", aliases: ["Fox News"] },
  { name: "MSNBC", x: -50, y: 38, logo: "msnbc", aliases: ["MSNBC"] },
  { name: "Vox", x: -50, y: 24, logo: "vox", aliases: ["Vox"] },
  { name: "Breitbart", x: 60, y: -16, logo: "breitbart", aliases: ["Breitbart"] },
  { name: "The Atlantic", x: -20, y: -36, logo: "atlantic", aliases: ["The Atlantic"] },
  { name: "National Review", x: 46, y: -38, logo: "nr", aliases: ["National Review"] },
  { name: "Guardian", x: -55, y: 10, aliases: ["The Guardian"] },
  { name: "HuffPost", x: -70, y: -50, aliases: ["The Huffington Post"] },
  { name: "Wash. Post", x: -30, y: 60, aliases: ["The Washington Post"] },
  { name: "Wash. Examiner", x: 70, y: 10, aliases: ["Washington Examiner"] },
  { name: "The Hill", x: -5, y: 50, aliases: ["The Hill"] },
  { name: "ABC", x: -5, y: 70, aliases: ["Abc News", "ABC News"] },
  { name: "Al Jazeera", x: -20, y: 50, aliases: ["Al Jazeera"] },
  { name: "TIME", x: -20, y: 58, aliases: ["Time"] },
  { name: "Axios", x: 5, y: 65, aliases: ["Axios"] },
  { name: "NY Post", x: 65, y: 40, aliases: ["New York Post"] },
  { name: "NPR", x: 0, y: 70, aliases: ["NPR"] },
  { name: "New Yorker", x: -45, y: 0, aliases: ["New Yorker"] },
  { name: "Fox Business", x: 75, y: -30, aliases: ["Fox Business"] },
  { name: "SCMP", x: 1, y: 57, aliases: ["South China Morning Post"] },
  { name: "DW", x: 3, y: 58, aliases: ["Dw Akademie"] },
  { name: "CBS", x: 2, y: 63, aliases: ["Cbs News"] },
  { name: "NBC", x: 2, y: 55, aliases: ["Nbc News"] },
  { name: "Bloomberg", x: 0, y: 70, aliases: ["Bloomberg"] },
  { name: "France 24", x: 1, y: 54, aliases: ["France 24"] },
  { name: "CBC", x: 4, y: 59, aliases: ["Cbc"] },
  { name: "Globe & Mail", x: -1, y: 66, aliases: ["Theglobeandmail"] },
];

const canonical = (publisher: string) => OUTLET_SPOTS.find((spot) =>
  spot.name.toLowerCase() === publisher.toLowerCase().trim() ||
  spot.aliases.some((alias) => alias.toLowerCase() === publisher.toLowerCase().trim()),
);

export function outletDisplayName(publisher: string | null | undefined) {
  publisher = typeof publisher === "string" && publisher.trim() ? publisher : "Source";
  return canonical(publisher)?.name ?? publisher.replace(/^the\s+/i, "");
}

export function shortPersonName(name: string) {
  if (/^xi\s/i.test(name)) return "Xi";
  return name.trim().split(/\s+/).at(-1) ?? name;
}

export type LeanArticle = StoryArticle & { meta?: { summary?: string; x_explanation?: string; y_explanation?: string } };
export type ArticleMapNode = { article: LeanArticle; x: number; y: number; width: number; height: number; leanX: number; leanY: number; count: number };

export type TopicOutletNode = {
  publisher: string;
  articles: LeanArticle[];
  /** The outlet's single best match for the topic: highest search score, newest on ties. */
  pick: LeanArticle;
  x: number;
  y: number;
  leanX: number;
  leanY: number;
  count: number;
  /** The article's exact rated spot; x/y may be nudged off it to avoid overlaps. */
  homeX?: number;
  homeY?: number;
};

/** Group topic results by outlet and place up to eight photo nodes without label collisions. */
export function layoutTopicOutlets(articles: LeanArticle[], width: number, height: number): TopicOutletNode[] {
  const sorted = [...articles].sort((a, b) => {
    const delta = Date.parse(b.ts_pub ?? "") - Date.parse(a.ts_pub ?? "");
    return (Number.isFinite(delta) ? delta : 0) || a.article_id - b.article_id;
  });
  const groups = new Map<string, LeanArticle[]>();
  for (const article of sorted) {
    const publisher = article.publisher?.trim() || "Other sources";
    const group = groups.get(publisher) ?? [];
    group.push(article);
    groups.set(publisher, group);
  }
  const scoreOf = (a: LeanArticle) => (typeof a.score === "number" && Number.isFinite(a.score) ? a.score : -Infinity);
  // One article per outlet (Ayuka 11/22): the most relevant one, placed at its own lean, no stacks.
  const all = [...groups.entries()].map(([publisher, values]) => {
    const pick = values.reduce((best, a) => (scoreOf(a) > scoreOf(best) ? a : best), values[0]);
    const placed = pick.x != null && pick.y != null;
    return {
      publisher,
      articles: values,
      pick,
      leanX: articleCoordinates(placed ? pick.x : values.reduce((sum, a) => sum + (a.x ?? 0), 0) / values.length),
      leanY: articleCoordinates(placed ? pick.y : values.reduce((sum, a) => sum + (a.y ?? 0), 0) / values.length),
      count: values.length,
    };
  });
  // Which outlets appear is unchanged (most coverage first); only the article shown per outlet changed.
  const rankNodes = (a: (typeof all)[number], b: (typeof all)[number]) =>
    b.count - a.count || scoreOf(b.pick) - scoreOf(a.pick) || a.publisher.localeCompare(b.publisher);
  all.sort(rankNodes);
  if (!all.length) return [];
  const selected = new Map(all.slice(0, 8).map((node) => [node.publisher, node]));
  const left = [...all].sort((a, b) => a.leanX - b.leanX)[0];
  const right = [...all].sort((a, b) => b.leanX - a.leanX)[0];
  for (const extreme of [left, right]) {
    if (!selected.has(extreme.publisher)) {
      const replace = [...selected.values()].sort((a, b) => rankNodes(b, a))[0];
      selected.delete(replace.publisher);
      selected.set(extreme.publisher, extreme);
    }
  }
  // Selected outlets first (most partisan placed first); if one has no room on its own side, the next outlet that fits takes its slot.
  // Spread (Ayuka 11/23): most articles rate as hard news, so raw y piled everything into the top half.
  // x stays the real lean (left/right is the point); y becomes the order within each side,
  // spread top to bottom (most hard news on top, most opinion at the bottom). No tethers: y is relative now.
  const sideOf = (node: { leanX: number }) => (node.leanX > 15 ? "R" : node.leanX < -15 ? "L" : "C");
  const spreadY = new Map<string, number>();
  const yTop = 62, yBottom = Math.max(yTop + 1, height - 58);
  for (const side of ["L", "C", "R"]) {
    const group = [...selected.values()].filter((node) => sideOf(node) === side).sort((a, b) => b.leanY - a.leanY || rankNodes(a, b));
    group.forEach((node, index) => spreadY.set(node.publisher, group.length === 1
      ? Math.max(yTop, Math.min(yBottom, height / 2 - (node.leanY / 100) * height * 0.38))
      : yTop + (index / (group.length - 1)) * (yBottom - yTop)));
  }
  const toNode = (node: (typeof all)[number]) => ({
    ...node,
    x: width / 2 + (node.leanX / 100) * width * 0.42,
    y: spreadY.get(node.publisher) ?? height / 2 - (node.leanY / 100) * height * 0.38,
  });
  const nodes = [
    ...[...selected.values()].sort((a, b) => Math.abs(b.leanX) - Math.abs(a.leanX) || rankNodes(a, b)),
    ...all.filter((node) => !selected.has(node.publisher)),
  ].map(toNode);
  const bounds = { w: 90, h: 82 };
  // Hub = 68px icon circle with the name under it (circle centered at 0.43h - 14).
  // Two obstacles instead of one big box: the hub circle, and its name label just under it, so bubbles can sit beside the circle.
  const hubY = height * 0.43 - 14;
  const hubCircle = { x: width / 2, y: hubY, w: 76, h: 76 };
  const hubLabel = { x: width / 2, y: hubY + 56, w: 170, h: 38 };
  // LEFT / RIGHT labels sit at the two ends of the middle line; keep tiles off them.
  const leftTag = { x: 34, y: height / 2, w: 60, h: 22 };
  const rightTag = { x: width - 34, y: height / 2, w: 64, h: 22 };
  // HARD NEWS / OPINION labels at the top and bottom of the middle line.
  const topTag = { x: width / 2, y: 14, w: 112, h: 16 };
  const bottomTag = { x: width / 2, y: height - 12, w: 100, h: 16 };
  const hitsHub = (rect: { x: number; y: number; w: number; h: number }) => collides(rect, hubCircle) || collides(rect, hubLabel) || collides(rect, leftTag) || collides(rect, rightTag) || collides(rect, topTag) || collides(rect, bottomTag);
  const collides = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
    Math.abs(a.x - b.x) < (a.w + b.w) / 2 + 8 && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + 8;
  const placed: TopicOutletNode[] = [];
  const maxX = Math.max(48, width - 48);
  const maxY = Math.max(52, height - 54);
  // A tile may be nudged to avoid overlap, but never across the middle line (Ayuka 11/23: Breitbart showed up on the left).
  // Left/right-leaning outlets stay on their side; near-center outlets stay in the middle band.
  const cx = width / 2;
  const sideOK = (node: { leanX: number }, x: number, _y: number) =>
    (node.leanX > 15 ? x >= cx + 12 : node.leanX < -15 ? x <= cx - 12
      : Math.abs(x - cx) <= width * 0.24 && (node.leanX < -5 ? x <= cx + 20 : node.leanX > 5 ? x >= cx - 20 : true));
  // Most partisan first, so the outlets that must sit at the edges get their spots before center ones fill them.
  for (const node of nodes) {
    if (placed.length >= 8) break;
    const origin = { x: node.x, y: node.y };
    let found: { x: number; y: number } | undefined;
    search: for (let radius = 0; radius <= Math.max(width, height); radius += 12) {
      const points = radius === 0 ? 1 : Math.max(12, Math.ceil(radius * 0.42));
      for (let i = 0; i < points; i++) {
        const angle = (i / points) * Math.PI * 2;
        const candidate = {
          x: Math.max(48, Math.min(maxX, origin.x + Math.cos(angle) * radius)),
          y: Math.max(52, Math.min(maxY, origin.y + Math.sin(angle) * radius)),
        };
        const rect = { ...candidate, ...bounds };
        if (!sideOK(node, candidate.x, candidate.y)) continue;
        if (hitsHub(rect)) continue;
        if (placed.some((other) => collides(rect, { x: other.x, y: other.y, ...bounds }))) continue;
        found = candidate;
        break search;
      }
    }
    if (!found) {
      const candidates: Array<{ x: number; y: number; distance: number }> = [];
      for (let y = 54; y <= maxY; y += 12) for (let x = 48; x <= maxX; x += 12) candidates.push({ x, y, distance: Math.hypot(x - origin.x, y - origin.y) });
      candidates.sort((a, b) => a.distance - b.distance);
      const sided = candidates.filter((candidate) => sideOK(node, candidate.x, candidate.y));
      found = sided.find((candidate) => {
        const rect = { x: candidate.x, y: candidate.y, ...bounds };
        return !hitsHub(rect) && placed.every((other) => !collides(rect, { x: other.x, y: other.y, ...bounds }));
      });
      // Side full: allow a small overlap rather than put the tile on the wrong side.
      if (!found) {
        const tight = { w: 66, h: 62 };
        found = sided.find((candidate) => {
          const rect = { x: candidate.x, y: candidate.y, ...tight };
          return !hitsHub(rect) && placed.every((other) => !collides(rect, { x: other.x, y: other.y, ...tight }));
        });
      }
    }
    if (!found) continue;
    node.x = found.x;
    node.y = found.y;
    placed.push(node);
  }
  return placed;
}

export function articleCoordinates(value: number | null | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.max(-100, Math.min(100, Math.abs(value) <= 1 ? value * 100 : value));
}

export function layoutStoryArticles(articles: LeanArticle[], width: number, height: number, selectedId?: number, countArticles: LeanArticle[] = articles, mode: "map" | "ring" = "map",
  hop: { center?: LeanArticle; root?: LeanArticle } = {}): ArticleMapNode[] {
  const sorted = [...articles].sort((a, b) => {
    const date = Date.parse(b.ts_pub ?? "") - Date.parse(a.ts_pub ?? "");
    return (Number.isFinite(date) ? date : 0) || a.article_id - b.article_id;
  });
  const primary = new Set<string>();
  const firstByOutlet = sorted.filter((article) => {
    const publisher = article.publisher?.toLowerCase() ?? `id:${article.article_id}`;
    if (primary.has(publisher)) return false;
    primary.add(publisher);
    return true;
  });
  const primaryIds = new Set(firstByOutlet.map((article) => article.article_id));
  let visible = firstByOutlet.concat(sorted.filter((article) => !primaryIds.has(article.article_id))).slice(0, mode === "ring" ? 14 : 12);
  if (mode === "ring") {
    // Hop mode: whatever sits in the center is not also a chip; the root story joins the ring once you hop away from it.
    const centerId = hop.center?.article_id ?? hop.root?.article_id;
    visible = visible.filter((article) => article.article_id !== centerId);
    if (hop.center && hop.root && hop.root.article_id !== hop.center.article_id && !visible.some((a) => a.article_id === hop.root!.article_id)) {
      visible = [hop.root, ...visible];
    }
    visible = visible.slice(0, 12);
  }
  const counts = new Map<string, number>();
  for (const article of countArticles) if (article.publisher) counts.set(article.publisher, (counts.get(article.publisher) ?? 0) + 1);
  const k = width / 200;
  const k2 = height / 200;
  const nodes: ArticleMapNode[] = visible.map((article) => ({
    article, leanX: articleCoordinates(article.x), leanY: articleCoordinates(article.y),
    x: (articleCoordinates(article.x) + 100) * k,
    y: (100 - articleCoordinates(article.y)) * k2,
    width: getSourceLogo(article.publisher ?? "") ? 74 : Math.max(72, Math.min(154, outletDisplayName(article.publisher ?? "Source").length * 8.2 + 26)),
    height: 40,
    count: counts.get(article.publisher ?? "") ?? 1,
  }));
  if (mode === "ring" && nodes.length) {
    // Ring: chips spread evenly around the story, ordered by each article's lean direction
    // (left-leaning on the left, right on the right, hard news up, opinion down).
    const TAU = Math.PI * 2;
    // Rank within this story (ties averaged) so the most-left outlet sits left even when all coverage leans one way.
    const origin = hop.center ?? hop.root;
    const pivot = origin ? { leanX: articleCoordinates(origin.x), leanY: articleCoordinates(origin.y) } as ArticleMapNode : undefined;
    const pool = pivot ? [...nodes, pivot] : nodes;
    const rank = (key: (n: ArticleMapNode) => number) => {
      const sorted = [...pool].sort((a, b) => key(a) - key(b));
      const m = new Map<ArticleMapNode, number>();
      sorted.forEach((n) => {
        const first = sorted.findIndex((o) => key(o) === key(n)), last = sorted.length - 1 - [...sorted].reverse().findIndex((o) => key(o) === key(n));
        m.set(n, pool.length > 1 ? ((first + last) / 2) / (pool.length - 1) * 2 - 1 : 0);
      });
      return m;
    };
    const rx0 = rank((n) => n.leanX), ry0 = rank((n) => n.leanY);
    // Direction is relative to whatever is in the center: further left of it goes left, harder news goes up.
    const px = pivot ? rx0.get(pivot)! : 0, py = pivot ? ry0.get(pivot)! : 0;
    const dir = (n: ArticleMapNode) => (Math.atan2((ry0.get(n)! - py) || 0.001, (rx0.get(n)! - px) || 0.001) + TAU) % TAU;
    const order = [...nodes].sort((a, b) => dir(a) - dir(b) || a.article.article_id - b.article.article_id);
    const step = TAU / order.length;
    const wrap = (v: number) => Math.atan2(Math.sin(v), Math.cos(v));
    let best = 0, bestCost = Infinity;
    for (let k = 0; k < 360; k++) {
      const off = (k / 360) * TAU;
      const cost = order.reduce((sum, n, i) => sum + wrap(off + i * step - dir(n)) ** 2, 0);
      if (cost < bestCost) { bestCost = cost; best = off; }
    }
    const maxHalf = Math.max(...order.map((n) => n.width / 2));
    const rx = Math.max(110, width / 2 - maxHalf - 6);
    const ry = Math.max(150, Math.min(height / 2 - 70, rx * 1.7));
    order.forEach((n, i) => {
      const a = best + i * step;
      const r = i % 2 ? 0.86 : 1;
      n.x = width / 2 + Math.cos(a) * rx * r;
      n.y = height / 2 - Math.sin(a) * ry * r;
    });
  }
  const hub = { x: width / 2, y: height / 2, width: 94, height: 112 };
  for (let pass = 0; pass < 400; pass++) {
    let moved = false;
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i], b = nodes[j];
      const ox = (a.width + b.width) / 2 + 8 - Math.abs(a.x - b.x);
      const oy = (a.height + b.height) / 2 + 8 - Math.abs(a.y - b.y);
      if (ox <= 0 || oy <= 0) continue;
      if (ox < oy) { const d = (a.x <= b.x ? -1 : 1) * ox / 2; a.x += d; b.x -= d; }
      else { const d = (a.y <= b.y ? -1 : 1) * oy / 2; a.y += d; b.y -= d; }
      moved = true;
    }
    for (const node of nodes) {
      const ox = (node.width + hub.width) / 2 + 8 - Math.abs(node.x - hub.x);
      const oy = (node.height + hub.height) / 2 + 8 - Math.abs(node.y - hub.y);
      if (ox > 0 && oy > 0) { if (ox < oy) node.x += (node.x <= hub.x ? -1 : 1) * ox; else node.y += (node.y <= hub.y ? -1 : 1) * oy; moved = true; }
      node.x = Math.max(node.width / 2 + 4, Math.min(width - node.width / 2 - 4, node.x));
      node.y = Math.max(node.height / 2 + 42, Math.min(height - node.height / 2 - 38, node.y));
    }
    if (!moved) break;
  }
  // Repulsion can stall against the canvas edges when a story's articles are
  // tightly clustered. Resolve any remaining collisions with a stable grid
  // search so no chip overlaps at rest.
  const overlaps = (a: ArticleMapNode, b: { x: number; y: number; width: number; height: number }) =>
    (a.width + b.width) / 2 + 8 > Math.abs(a.x - b.x) && (a.height + b.height) / 2 + 8 > Math.abs(a.y - b.y);
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (!overlaps(node, hub) && nodes.slice(0, i).every((other) => !overlaps(node, other))) continue;
    let placed = false;
    if (mode === "ring") {
      // Keep the chip on its own ray from the center: nudge the angle a little and push outward, never jump to a corner.
      const ox = node.x - width / 2, oy = node.y - height / 2;
      const clampX = (v: number) => Math.max(node.width / 2 + 4, Math.min(width - node.width / 2 - 4, v));
      const clampY = (v: number) => Math.max(node.height / 2 + 42, Math.min(height - node.height / 2 - 38, v));
      search: for (const scale of [1, 1.12, 1.25, 1.4, 1.6, 1.85, 0.9, 0.8]) {
        for (const t of [0, 0.1, -0.1, 0.2, -0.2, 0.3, -0.3]) {
          node.x = clampX(width / 2 + (ox * Math.cos(t) - oy * Math.sin(t)) * scale);
          node.y = clampY(height / 2 + (ox * Math.sin(t) + oy * Math.cos(t)) * scale);
          if (!overlaps(node, hub) && nodes.slice(0, i).every((other) => !overlaps(node, other))) { placed = true; break search; }
        }
      }
      if (placed) continue;
      node.x = clampX(width / 2 + ox); node.y = clampY(height / 2 + oy);
    }
    for (let y = node.height / 2 + 42; y <= height - node.height / 2 - 38 && !placed; y += 22) {
      for (let x = node.width / 2 + 4; x <= width - node.width / 2 - 4; x += 22) {
        node.x = x; node.y = y;
        if (!overlaps(node, hub) && nodes.slice(0, i).every((other) => !overlaps(node, other))) { placed = true; break; }
      }
    }
  }
  // Keep selected id available for stable deterministic callers; it only affects chip dimensions at render time.
  void selectedId;
  return nodes;
}

const TOPIC_FILLER = new Set(["us", "u", "s", "the", "of", "and", "in", "on", "for", "a", "results", "result", "outcomes", "outcome", "news", "latest", "update", "updates"]);
const topicTokens = (label: string) => new Set(
  label.toLowerCase().replace(/u\.s\./g, "us").replace(/[^a-z0-9 ]/g, " ").split(/\s+/)
    .map((word) => word.replace(/s$/, ""))
    .filter((word) => word && !TOPIC_FILLER.has(word) && !/^\d{4}$/.test(word)),
);

/** Drop near-duplicate topic names ("Midterm Election Results" vs "2026 Midterm Election Outcomes") so each circle is a real choice. */
export function distinctTopics(labels: string[], max = 4): string[] {
  const kept: Array<{ label: string; tokens: Set<string> }> = [];
  for (const label of labels) {
    const tokens = topicTokens(label);
    const duplicate = kept.some((other) => {
      const shared = [...tokens].filter((word) => other.tokens.has(word)).length;
      const smaller = Math.min(tokens.size, other.tokens.size);
      const union = new Set([...tokens, ...other.tokens]).size;
      return (smaller >= 2 && shared === smaller) || (union > 0 && shared / union >= 0.6);
    });
    if (!duplicate) kept.push({ label, tokens });
    if (kept.length >= max) break;
  }
  return kept.map((item) => item.label);
}

/** Topic circles on an arc below the article (people sit above it). */
export function layoutArticleTopics(labels: string[], cx: number, cy: number, width: number, height: number) {
  const n = labels.length;
  const rx = Math.min(width * 0.36, 150);
  const ry = Math.min(135, Math.max(90, height - cy - 75));
  return labels.map((label, index) => {
    // Few topics sit close under the article; more fan out wider.
    const half = n <= 1 ? 0 : Math.min(0.34, 0.12 * (n - 1) + 0.08);
    const angle = Math.PI * (0.5 + half - (n <= 1 ? 0 : (2 * half * index) / (n - 1)));
    return { label, x: cx + Math.cos(angle) * rx, y: cy + Math.sin(angle) * ry };
  });
}
