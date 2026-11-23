// Run with node scripts/test-bigger-picture.cjs; --live probes the configured API without logging credentials.
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const ts = require('typescript');
const source = ts.transpileModule(fs.readFileSync('app/lib/biggerPicture.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
function loader(fetch, config = {}) {
  const exports = {};
  vm.runInNewContext(source, { exports, require: () => ({
    getRecommenderConfig: () => ({ apiBaseUrl: 'https://test', ...config }),
    getRecommenderHeaders: () => config.headers || {},
  }), fetch, AbortController, setTimeout, clearTimeout });
  return exports;
}
const article = (id, publisher, image_url = null) => ({ article_id: id, publisher, image_url });
const entities = [1, 2, 3, 4].map((entity_id) => ({ entity_id, salience: 5 - entity_id,
  name: ['Donald Trump', 'Xi Jinping', 'Vladimir Putin', 'Other Person'][entity_id - 1], description: 'President' }));
const focus = { ...article(1, 'Focus'), entities, cluster_id: null, cluster_size: null };
async function run(focusValue, lists, cluster) {
  const calls = [];
  const api = loader(async (url) => {
    const path = url.replace('https://test', ''); calls.push(path);
    if (path.includes('/article/')) return { ok: true, json: async () => focusValue };
    if (path.includes('/cluster/')) return { ok: true, json: async () => cluster };
    const [, eid, days] = path.match(/entity\/(\d+)\?recency_days=(\d+)/);
    return { ok: true, json: async () => ({ articles: lists[days][eid - 1] }) };
  });
  const pending = api.loadStory('1');
  assert.equal(pending, api.loadStory('1'));
  return { result: await pending, calls };
}
async function tests() {
  const a = article(2, 'A'), b = article(3, 'B'), c = article(4, 'A');
  const normal = [[a, b, c, article(9, 'Unrelated'), a], [a, b, c], []];
  let { result, calls } = await run(focus, { 3: normal });
  assert.deepEqual(Array.from(result.outlets), ['A', 'B', 'Focus']);
  assert.equal(result.people.length, 3);
  assert.equal(result.articles.length, 4);
  assert.equal(Object.keys(result.outletArticles).length, 3);
  assert.equal(calls.length, 4);
  assert(calls.slice(1).every((p) => p.endsWith('recency_days=3&limit=200')));
  ({ result, calls } = await run(focus, { 3: [[], [], []], 7: normal }));
  assert.equal(result.outlets.length, 3); assert.equal(calls.length, 7);
  ({ result } = await run(focus, { 3: [[a, a], [], []], 7: [[a, a], [], []] }));
  assert.equal(result, null); // Repeated entries within one list never count as co-occurrences.
  ({ result } = await run(focus, { 3: [[article(2, 'The Focus'), b], [article(2, 'focus'), b], []],
    7: [[], [], []] })); assert.equal(result, null);
  const clustered = { ...focus, cluster_id: 10, cluster_size: 4 };
  ({ result } = await run(clustered, { 3: normal }, { size: 3,
    articles: [article(1, 'W'), article(2, 'X'), article(3, 'Y')] }));
  assert.deepEqual(Array.from(result.outlets), ['A', 'B', 'Focus']); // Equal outlet counts keep co-entity story.
  ({ result, calls } = await run({ ...clustered, cluster_size: 2 }, { 3: normal }));
  assert.equal(calls.length, 4);

  ({ result } = await run(clustered, { 3: normal }, { size: 4,
    articles: [article(1, 'W'), article(2, 'X'), article(3, 'Y'), article(4, 'Z')] }));
  assert.deepEqual(Array.from(result.outlets), ['W', 'X', 'Y', 'Z']);
  ({ result } = await run(clustered, { 3: normal }, { size: 151, articles: [a, b] }));
  assert.equal(result.outlets.length, 3);
  ({ result, calls } = await run({ ...clustered, cluster_size: 3000 }, { 3: normal }));
  assert.equal(calls.length, 4);
  ({ result, calls } = await run(clustered, { 3: [[], [], []], 7: [[], [], []] }));
  assert.equal(result, null); assert.equal(calls.length, 7);
  // Each entity request must start before any of the three responses resolves.
  let started = 0;
  const releases = [];
  const parallel = loader(async (url) => {
    if (url.includes('/article/')) return { ok: true, json: async () => focus };
    const index = started++;
    await new Promise((resolve) => releases.push(resolve));
    return { ok: true, json: async () => ({ articles: normal[index] || [] }) };
  });
  const parallelResult = parallel.loadStory('1');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(started, 3);
  releases.forEach((resolve) => resolve());
  await parallelResult;
  let requests = 0;
  const failed = loader(async () => { requests++; throw Error('offline'); });
  assert.equal(await failed.loadStory('1'), null);
  assert.equal(await failed.loadStory('1'), null); assert.equal(requests, 1);
  const layoutSource = ts.transpileModule(fs.readFileSync('app/lib/biggerPictureLayout.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const layoutExports = {};
  vm.runInNewContext(layoutSource, { exports: layoutExports, require: () => ({ getSourceLogo: () => null }) });
  const fixture = Array.from({ length: 12 }, (_, i) => ({ article_id: i + 1, publisher: `Outlet ${i % 6}`,
    title: `Article ${i + 1}`, ts_pub: new Date(1700000000000 + i * 1000).toISOString(), x: i % 2 ? 0.1 : -0.1, y: 0.2 }));
  const placed = layoutExports.layoutStoryArticles(fixture, 390, 500);
  assert.equal(placed.length, 12);
  assert.equal(layoutExports.articleCoordinates(0), 0);
  assert.equal(layoutExports.articleCoordinates(0.5), 50);
  const secondPlacement = layoutExports.layoutStoryArticles(fixture, 390, 500);
  assert.equal(JSON.stringify(placed), JSON.stringify(secondPlacement), 'article layout must be deterministic');
  for (let i = 0; i < placed.length; i++) {
    const a = placed[i];
    const hubOverlapX = (a.width + 94) / 2 + 8 - Math.abs(a.x - 195);
    const hubOverlapY = (a.height + 112) / 2 + 8 - Math.abs(a.y - 250);
    assert(!(hubOverlapX > 0 && hubOverlapY > 0), `article ${a.article.article_id} overlaps story hub`);
    for (let j = i + 1; j < placed.length; j++) {
      const b = placed[j];
      assert(!((a.width + b.width) / 2 + 8 > Math.abs(a.x - b.x) && (a.height + b.height) / 2 + 8 > Math.abs(a.y - b.y)),
        `article chips ${a.article.article_id}/${b.article.article_id} overlap`);
    }
  }
  const topicFixture = Array.from({ length: 40 }, (_, i) => ({ article_id: i + 100, publisher: `Topic Outlet ${i % 10}`,
    title: `Topic story ${i + 1}`, ts_pub: new Date(1700000000000 + i * 60000).toISOString(), x: (i % 10 - 5) / 5, y: (i % 7 - 3) / 4 }));
  const topicNodes = layoutExports.layoutTopicOutlets(topicFixture, 390, 448);
  const topicNodesAgain = layoutExports.layoutTopicOutlets(topicFixture, 390, 448);
  assert(topicNodes.length <= 8, 'topic map must cap photo bubbles at eight outlets');
  assert.equal(JSON.stringify(topicNodes), JSON.stringify(topicNodesAgain), 'topic outlet layout must be deterministic');
  for (let i = 0; i < topicNodes.length; i++) for (let j = i + 1; j < topicNodes.length; j++) {
    const a = topicNodes[i], b = topicNodes[j];
    assert(!((90 + 90) / 2 + 8 > Math.abs(a.x - b.x) && (82 + 82) / 2 + 8 > Math.abs(a.y - b.y)),
      `topic outlet bubbles ${a.publisher}/${b.publisher} overlap`);
  }
  for (const node of topicNodes) {
    const hubY = 448 * 0.43 - 14;
    assert(!((76 + 90) / 2 + 8 > Math.abs(node.x - 195) && (76 + 82) / 2 + 8 > Math.abs(node.y - hubY)),
      `topic outlet bubble ${node.publisher} overlaps center topic circle`);
    assert(!((170 + 90) / 2 + 8 > Math.abs(node.x - 195) && (38 + 82) / 2 + 8 > Math.abs(node.y - (hubY + 56))),
      `topic outlet bubble ${node.publisher} overlaps center topic name`);
    const d = node.x - 195, v = node.y - 224;
    assert(!((node.leanX > 15 && d < 0) || (node.leanX < -15 && d > 0) || (node.leanY > 25 && v > 0) || (node.leanY < -25 && v < 0)),
      `topic outlet bubble ${node.publisher} was nudged across the middle line`);
  }
  console.log('PASS: story and topic data rules, cache/failure behavior, lean coordinates, deterministic placement, bubble separation, and center obstacle');
}
async function live() {
  const env = fs.readFileSync('.env.local', 'utf8');
  const value = (key) => env.match(new RegExp(key + '=([^\\r\\n]+)'))?.[1].trim().replace(/^["']|["']$/g, '');
  const base = value('EXPO_PUBLIC_RECOMMENDER_API_URL');
  const key = value('EXPO_PUBLIC_RECOMMENDER_API_KEY');
  if (!base || !key) throw Error('Missing live configuration');
  for (const id of ['304597', '305582', '305904']) {
    const responses = [];
    const api = loader(async (url, options) => {
      const response = await fetch(url, options);
      const data = await response.json();
      responses.push({ path: new URL(url).pathname + new URL(url).search, data });
      return { ok: response.ok, json: async () => data };
    }, { apiBaseUrl: base, headers: { 'X-API-Key': key } });
    const result = await api.loadStory(id);
    const details = await Promise.all((result?.articles ?? []).slice(0, 12).map((article) => api.loadArticleDetails(article.article_id).catch(() => null)));
    const probe = id === '304597' ? await api.loadArticleDetails(306386).catch(() => null) : null;
    const probeSearch = probe ? await api.searchTopicArticles(probe.title).catch(() => null) : null;
    const probeMatch = probeSearch && (Array.isArray(probeSearch) ? probeSearch : probeSearch.articles ?? probeSearch.results ?? []).find((a) => Number(a.article_id ?? a.id) === 306386);
    const entityLists = responses.filter((r) => r.path.includes('/entity/'));
    const days = entityLists.at(-1)?.path.match(/recency_days=(\d+)/)?.[1];
    const lists = entityLists.filter((r) => r.path.includes('recency_days=' + days + '&'));
    const counts = new Map();
    for (const { data } of lists) for (const aid of new Set(data.articles.map((a) => a.article_id))) counts.set(aid, (counts.get(aid) || 0) + 1);
    const ids = new Set([...counts].filter(([, n]) => n >= 2).map(([aid]) => aid)); ids.add(Number(id));
    const cluster = responses.find((r) => r.path.includes('/cluster/'))?.data;
    const storyArticles = lists.flatMap(({ data }) => data.articles).filter((a) => ids.has(a.article_id));
    storyArticles.push(responses[0].data);
    const outletCount = (articles) => new Set(articles.map((a) => a.publisher?.trim().toLowerCase().replace(/^the\s+/, '')).filter(Boolean)).size;
    const useCluster = cluster && cluster.size >= 3 && cluster.size <= 150 && outletCount(cluster.articles) > outletCount(storyArticles);
    const topicArticles = await api.searchTopicArticles('U.S.-China Summits');
    const topicRows = Array.isArray(topicArticles) ? topicArticles : topicArticles.articles ?? topicArticles.results ?? [];
    const topicWeek = topicRows.filter((a) => { const ts = Date.parse(a.ts_pub ?? ''); return Number.isFinite(ts) && ts >= Date.now() - 7 * 86400000; });
    console.log(JSON.stringify({ id, outlets: result?.outlets, people: result?.people, topics: result?.topics,
      coEntityArticles: ids.size, coEntityOutlets: outletCount(storyArticles),
      selectedArticles: useCluster ? new Set(cluster.articles.map((a) => a.article_id)).size : ids.size,
      selectedSource: useCluster ? 'cluster' : 'co-entity', clusterSize: responses[0]?.data.cluster_size,
      articleDetailFetch: { count: details.filter(Boolean).length, withMetaSummary: details.filter((a) => a?.meta?.summary).length,
        withLeanExplanations: details.filter((a) => a?.meta?.x_explanation || a?.meta?.y_explanation).length,
        samples: details.filter(Boolean).map((a) => ({ id: a.article_id, publisher: a.publisher, summary: Boolean(a.meta?.summary), xExplanation: Boolean(a.meta?.x_explanation), yExplanation: Boolean(a.meta?.y_explanation) })),
        coordinateRange: details.filter(Boolean).map((a) => [a.x, a.y]) },
      detailProbe: probe ? { id: probe.article_id, title: probe.title, hasSummary: Boolean(probe.meta?.summary), hasX: Boolean(probe.meta?.x_explanation), hasY: Boolean(probe.meta?.y_explanation), x: probe.x, y: probe.y } : undefined,
      searchDetailProbe: probeMatch ? { id: probeMatch.article_id ?? probeMatch.id, hasMeta: Boolean(probeMatch.meta), hasSummary: Boolean(probeMatch.meta?.summary), hasX: Boolean(probeMatch.meta?.x_explanation), hasY: Boolean(probeMatch.meta?.y_explanation) } : null,
      requests: responses.length, topicTap: { name: 'U.S.-China Summits', matchesWithin7Days: topicWeek.length, sampleTitles: topicWeek.slice(0, 5).map((a) => a.title) } }));
  }
}
(async () => { await tests(); if (process.argv.includes('--live')) await live(); })().catch((error) => {
  console.error(process.argv.includes('--live') ? 'Harness failed (details suppressed to protect live configuration)' : error.stack); process.exitCode = 1;
});
