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

export function outletDisplayName(publisher: string) {
  return canonical(publisher)?.name ?? publisher.replace(/^the\s+/i, "");
}

export function shortPersonName(name: string) {
  if (/^xi\s/i.test(name)) return "Xi";
  return name.trim().split(/\s+/).at(-1) ?? name;
}

export type LeanArticle = StoryArticle & { meta?: { summary?: string; x_explanation?: string; y_explanation?: string } };
export type ArticleMapNode = { article: LeanArticle; x: number; y: number; width: number; height: number; leanX: number; leanY: number; count: number };

export function articleCoordinates(value: number | null | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.max(-100, Math.min(100, Math.abs(value) <= 1 ? value * 100 : value));
}

export function layoutStoryArticles(articles: LeanArticle[], width: number, height: number, selectedId?: number, countArticles: LeanArticle[] = articles): ArticleMapNode[] {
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
  const visible = firstByOutlet.concat(sorted.filter((article) => !primaryIds.has(article.article_id))).slice(0, 12);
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
