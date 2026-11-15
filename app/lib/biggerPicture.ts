import { getRecommenderConfig, getRecommenderHeaders } from './recommenderConfig';

type Entity = { entity_id: number; name: string; description?: string | null; salience: number };
type GraphArticle = { article_id: number; publisher: string | null; image_url: string | null };
type ArticleFocus = {
  article_id: number; publisher: string | null;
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
  const entities = [...focus.entities].sort((a, b) => b.salience - a.salience).slice(0, 3);
  const publisherKey = (name: string) => name.toLowerCase().replace(/^the\s+/, '');
  const outletsFor = (articles: GraphArticle[]) => {
    const publishers = new Map<string, { name: string; count: number }>();
    for (const article of articles) {
      const name = article.publisher?.trim();
      if (!name) continue;
      const key = publisherKey(name);
      const entry = publishers.get(key);
      if (entry) entry.count++;
      else publishers.set(key, { name, count: 1 });
    }
    return [...publishers.values()].sort((a, b) => b.count - a.count).map(({ name }) => name);
  };
  const coEntityStory = async (days: number) => {
    const lists = await Promise.all(entities.map((entity) =>
      get<Coverage>('/v1/graph/entity/' + entity.entity_id + '?recency_days=' + days + '&limit=200')));
    const matches = new Map<number, { article: GraphArticle; count: number }>();
    for (const list of lists) {
      for (const article of new Map(list.articles.map((article) => [article.article_id, article])).values()) {
        const entry = matches.get(article.article_id);
        if (entry) entry.count++;
        else matches.set(article.article_id, { article, count: 1 });
      }
    }
    const story = new Map([...matches].filter(([, entry]) => entry.count >= 2)
      .map(([id, entry]) => [id, entry.article]));
    story.set(focus.article_id, focus);
    return [...story.values()];
  };
  let articles = await coEntityStory(3);
  if (outletsFor(articles).length < 3) articles = await coEntityStory(7);
  let outlets = outletsFor(articles);
  if (outlets.length < 3) return null;
  if (focus.cluster_id != null && (focus.cluster_size ?? 0) >= 3 && (focus.cluster_size ?? 0) <= 150) {
    const cluster = await get<Coverage>('/v1/graph/cluster/' + focus.cluster_id + '?limit=150');
    const clusterArticles = [...new Map(cluster.articles.map((article) => [article.article_id, article])).values()];
    const clusterOutlets = outletsFor(clusterArticles);
    const size = cluster.size ?? clusterArticles.length;
    if (size >= 3 && size <= 150 && clusterOutlets.length > outlets.length) {
      articles = clusterArticles;
      outlets = clusterOutlets;
    }
  }
  return {
    outlets,
    people: entities.filter(isPerson).slice(0, 3).map((entity) => entity.name),
    image: articles.find((article) => String(article.article_id) !== id && article.image_url)?.image_url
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
