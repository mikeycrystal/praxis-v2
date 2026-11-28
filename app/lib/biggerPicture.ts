import { getRecommenderConfig, getRecommenderHeaders } from './recommenderConfig';

type Entity = { entity_id: number; name: string; description?: string | null; salience: number };
export type StoryArticle = { article_id: number; title: string; publisher: string | null; image_url: string | null; ts_pub: string | null; x: number | null; y: number | null; url: string | null; score?: number | null; meta?: { summary?: string; x_explanation?: string; y_explanation?: string } };
type GraphArticle = Partial<StoryArticle> & { article_id: number; publisher: string | null; image_url: string | null };
type ArticleFocus = {
  article_id: number; publisher: string | null;
  cluster_id: number | null; cluster_size: number | null;
  image_url: string | null; entities: Entity[];
};
type Coverage = { size?: number; articles: GraphArticle[] };
export type BiggerPicture = { outlets: string[]; people: string[]; image: string | null; articles: StoryArticle[]; outletArticles: Record<string, StoryArticle[]>; entities: Entity[]; topics: string[] };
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
export const isPerson = (entity: Entity) =>
  /\b(president|politician|senator|minister|governor|businessman|businesswoman|journalist|entrepreneur|billionaire|secretary of|representative|lawyer|actor|actress|ceo)\b/i.test(entity.description ?? '') &&
  !/\b(country|organization|organisation|agency|company|political party|department|newspaper|network)\b/i.test(entity.description ?? '') &&
  entity.name.trim().split(/\s+/).length >= 2;

// Last name, keeping particles that belong to it (Chris Van Hollen -> Van Hollen, Charles de Gaulle -> de Gaulle)
// and skipping suffixes (Martin Luther King Jr. -> King).
const NAME_PARTICLES = new Set(['van', 'von', 'de', 'da', 'del', 'della', 'der', 'den', 'di', 'du', 'la', 'le', 'al', 'el', 'bin', 'ibn', 'dos', 'das', 'st.', 'ter']);
export const shortPersonName = (name: string) => {
  if (/^Xi\s/i.test(name)) return 'Xi';
  const parts = name.trim().split(/\s+/);
  while (parts.length > 1 && /^(jr|sr|ii|iii|iv)\.?$/i.test(parts.at(-1)!.replace(/,$/, ''))) parts.pop();
  let start = parts.length - 1;
  while (start > 1 && NAME_PARTICLES.has(parts[start - 1].toLowerCase())) start--;
  return parts.slice(start).join(' ').replace(/,$/, '');
};


// On-story relevance from headlines: the story's own recurring words (minus the people) plus the people's names.
const STOP = new Set('the a an and or of to in on for with as at by from is are be will says said after over amid into about his her their its this that what how why who new more than not but has have had he she they we you it was were up out first next week set plans plan'.split(' '));
const tokens = (title: string) => (title.toLowerCase().replace(/[’']s\b/g, '').match(/[a-z]+/g) ?? []).filter((t) => !STOP.has(t));
export function storyRelevance(articles: Array<{ article_id: number; title?: string | null }>, entityNames: string[]) {
  const names = new Set(entityNames.flatMap((name) => tokens(name)));
  const nameHitsOf = (ts: Set<string>) => [...names].filter((n) => ts.has(n)).length;
  // Core words: ones that recur (3+) in headlines naming at least two of the story's people,
  // so side threads that share one name (a Putin piece on Crimea) don't qualify.
  const df = new Map<string, number>();
  for (const a of articles) {
    const ts = new Set(tokens(a.title ?? ''));
    if (nameHitsOf(ts) < 2) continue;
    for (const t of ts) if (!names.has(t) && t.length >= 4) df.set(t, (df.get(t) ?? 0) + 1);
  }
  const keywords = new Set([...df].filter(([, n]) => n >= 3).map(([t]) => t));
  const score = (title: string) => {
    const ts = new Set(tokens(title));
    const nameHits = nameHitsOf(ts);
    const kwHits = [...keywords].filter((k) => ts.has(k)).length;
    return { nameHits, kwHits, onStory: nameHits >= 2 || kwHits >= 2 || (nameHits >= 1 && kwHits >= 1), value: nameHits + kwHits };
  };
  return { keywords, score };
}

async function load(id: string): Promise<BiggerPicture | null> {
  const focus = await get<ArticleFocus & Partial<StoryArticle> & { topics?: Array<string | { name?: string }> }>('/v1/graph/article/' + encodeURIComponent(id));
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
  // Cluster only depends on the focus, so fetch it alongside the entity lists (one round fewer).
  const clusterSize = focus.cluster_size ?? 0;
  const clusterP: Promise<Coverage | null> | null = focus.cluster_id != null && clusterSize >= 3 && clusterSize <= 150
    ? get<Coverage>('/v1/graph/cluster/' + focus.cluster_id + '?limit=150').catch(() => null) : null;
  let articles = await coEntityStory(3);
  if (outletsFor(articles).length < 3) articles = await coEntityStory(7);
  let outlets = outletsFor(articles);
  // The story cluster counts too (11/27): about a sixth of feed cards had a
  // real multi-outlet cluster (Ebola 10 outlets, Black Friday 6) but entity
  // names too generic to match, and used to bail here before the cluster check.
  const cluster: Coverage | null = clusterP ? await clusterP : null;
  if (cluster) {
    const clusterArticles = [...new Map(cluster.articles.map((article) => [article.article_id, article])).values()];
    const clusterOutlets = outletsFor(clusterArticles);
    const size = cluster.size ?? clusterArticles.length;
    if (size >= 3 && size <= 150 && clusterOutlets.length > outlets.length) {
      articles = clusterArticles;
      outlets = clusterOutlets;
    }
  }
  if (outlets.length < 3) return null;
  // Drop articles that only share a name with the story (e.g. a Putin piece about a different event).
  const relevance = storyRelevance(articles.map((a) => ({ article_id: a.article_id, title: a.title })), entities.map((e) => e.name));
  const onStory = articles.filter((a) => a.article_id === focus.article_id || relevance.score(a.title ?? '').onStory);
  if (outletsFor(onStory).length >= 3) { articles = onStory; outlets = outletsFor(onStory); }
  const normalizedArticles = articles.map((a) => ({ article_id: a.article_id, title: a.title ?? '', publisher: a.publisher, image_url: a.image_url, ts_pub: a.ts_pub ?? null, x: a.x ?? null, y: a.y ?? null, url: a.url ?? null }));
  const outletArticles: Record<string, StoryArticle[]> = {};
  for (const article of normalizedArticles) if (article.publisher) (outletArticles[article.publisher] ??= []).push(article);
  return {
    outlets,
    people: entities.filter(isPerson).slice(0, 3).map((entity) => entity.name),
    image: articles.find((article) => String(article.article_id) !== id && article.image_url)?.image_url
      ?? focus.image_url,
    articles: normalizedArticles,
    outletArticles,
    entities,
    topics: (focus.topics ?? []).map((topic) => typeof topic === 'string' ? topic : topic.name ?? '').filter(Boolean),
  };
}

// Last outcome per article, for the missing-button diagnostic on the card back.
const loadOutcome = new Map<string, string>();
export const bigPictureOutcome = (id: string) => loadOutcome.get(id) ?? (cache.has(id) ? 'pending' : 'never');

export function getBiggerPicture(id: string) {
  let pending = cache.get(id);
  if (!pending) {
    // A failed request is not remembered, so the next ask retries; a story that
    // simply has too little coverage (null) is.
    pending = load(id).then((value) => {
      loadOutcome.set(id, value ? 'ok' : 'thin');
      return value;
    }, (error) => {
      loadOutcome.set(id, 'error: ' + String(error?.message ?? error).slice(0, 80));
      cache.delete(id);
      return null;
    });
    cache.set(id, pending);
  }
  return pending;
}

export const loadStory = getBiggerPicture;

const keyedCache = new Map<string, Promise<any>>();
const cachedGet = <T,>(key: string, path: string) => {
  let pending = keyedCache.get(key);
  if (!pending) { pending = get<T>(path); keyedCache.set(key, pending); }
  return pending as Promise<T>;
};
export type EntityCoverage = { articles: StoryArticle[]; co_entities: Entity[]; description?: string | null };
export const loadEntity = (eid: number) => cachedGet<EntityCoverage>(`entity:${eid}`, `/v1/graph/entity/${eid}?recency_days=7&limit=60`);
// Topic taps search the last 2 weeks (the map shows current coverage; the full-corpus
// search took 2.5-5s per tap). A thin result falls back to all time.
const topicSearchCount = (result: any) => (Array.isArray(result) ? result : result?.articles ?? []).length;
export const searchTopicArticles = (name: string) => {
  const key = `topic-articles:${name.toLowerCase()}`;
  let pending = keyedCache.get(key);
  if (!pending) {
    const q = encodeURIComponent(name);
    pending = get<any>(`/v1/articles/search?q=${q}&limit=40&recency_days=14`)
      .then((recent) => topicSearchCount(recent) >= 4 ? recent : get<any>(`/v1/articles/search?q=${q}&limit=40`));
    pending.catch(() => keyedCache.delete(key));
    keyedCache.set(key, pending);
  }
  return pending;
};
export const searchTopicDescription = (name: string) => cachedGet<any>(`topic-description:${name.toLowerCase()}`, `/v1/topics/search?q=${encodeURIComponent(name)}&limit=5`);

export function loadArticleDetails(id: number) {
  return cachedGet<any>(`article-detail:${id}`, `/v1/articles/${id}`).then((value) => {
    const article = value?.article ?? value?.data ?? value;
    const meta = article.meta ?? {};
    return {
      article_id: Number(article.article_id ?? article.id ?? id),
      title: article.title ?? "",
      publisher: article.publisher ?? article.publisher_name ?? null,
      image_url: article.image_url ?? null,
      ts_pub: article.ts_pub ?? null,
      x: article.x ?? null,
      y: article.y ?? null,
      url: article.url ?? null,
      meta: {
        summary: meta.summary ?? article.summary ?? article.lede ?? undefined,
        x_explanation: meta.x_explanation ?? article.x_explanation ?? undefined,
        y_explanation: meta.y_explanation ?? article.y_explanation ?? undefined,
      },
    } as StoryArticle;
  });
}
