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
  console.log('PASS: intersection, unique list membership, focus inclusion, ranking, top-three people, retry, hide, cluster bounds/preference, cache, fail closed');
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
      requests: responses.length, topicTap: { name: 'U.S.-China Summits', matchesWithin7Days: topicWeek.length, sampleTitles: topicWeek.slice(0, 5).map((a) => a.title) } }));
  }
}
(async () => { await tests(); if (process.argv.includes('--live')) await live(); })().catch(() => {
  console.error('Harness failed (details suppressed to protect live configuration)'); process.exitCode = 1;
});
