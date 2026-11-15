import { getRecommenderConfig, getRecommenderHeaders } from './recommenderConfig';

type Entity = { entity_id: number; name: string; description?: string | null; salience: number };
type GraphArticle = { article_id: number; publisher: string | null; image_url: string | null };
type ArticleFocus = {
  cluster_id: number | null; cluster_size: number | null;
  image_url: string | null; entities: Entity[];
};
type Coverage = { size?: number; articles: GraphArticle[] };
export type BiggerPicture = { outlets: string[]; people: string[]; image: string | null };
const cache = new Map<string, Promise<BiggerPicture | null>>();

async function get<T>(path: string): Promise<T> {
  const { apiBaseUrl } = getRecommenderConfig();
  if (!apiBaseUrl) throw new Error('Missing graph API URL');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(apiBaseUrl.replace(/\/$/, '') + path, {
      headers: getRecommenderHeaders(),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error('Graph request failed');
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

// The API has no entity type. Be conservative and omit ambiguous names.
const isPerson = (entity: Entity) =>
  /\b(president|politician|senator|minister|governor|businessman|businesswoman|journalist|entrepreneur|billionaire|secretary of|representative|lawyer|actor|actress|ceo)\b/i.test(entity.description ?? '') &&
  !/\b(country|organization|organisation|agency|company|political party|department|newspaper|network)\b/i.test(entity.description ?? '') &&
  entity.name.trim().split(/\s+/).length >= 2;

export const shortPersonName = (name: string) =>
  /^Xi\s/i.test(name) ? 'Xi' : name.trim().split(/\s+/).at(-1)!;

async function load(id: string): Promise<BiggerPicture | null> {
  const focus = await get<ArticleFocus>('/v1/graph/article/' + encodeURIComponent(id));
  const entities = [...focus.entities].sort((a, b) => b.salience - a.salience);
  const entityCoverage = () => entities[0]
    ? get<Coverage>('/v1/graph/entity/' + entities[0].entity_id + '?recency_days=30&limit=100')
    : Promise.resolve(null);
  let coverage = focus.cluster_id != null && (focus.cluster_size ?? 0) <= 300
    ? await get<Coverage>('/v1/graph/cluster/' + focus.cluster_id + '?limit=100')
    : await entityCoverage();
  if (coverage && (coverage.size ?? 0) > 300) coverage = await entityCoverage();
  if (!coverage) return null;
  const publishers = new Map<string, string>();
  for (const article of coverage.articles) {
    const name = article.publisher?.trim();
    if (name) publishers.set(name.toLowerCase().replace(/^the\s+/, ''), name);
  }
  const outlets = [...publishers.values()];
  if (outlets.length < 3) return null;
  return {
    outlets,
    people: entities.filter(isPerson).slice(0, 3).map((entity) => entity.name),
    image: coverage.articles.find((article) => String(article.article_id) !== id && article.image_url)?.image_url
      ?? focus.image_url,
  };
}

export function getBiggerPicture(id: string) {
  let pending = cache.get(id);
  if (!pending) {
    pending = load(id).catch(() => null);
    cache.set(id, pending);
  }
  return pending;
}
