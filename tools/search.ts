#!/usr/bin/env bun
// @ts-nocheck
const usage = `bun tools/search.ts sound "nervous gulp" [COUNTRY]
bun tools/search.ts trending COUNTRY
bun tools/search.ts gif "suspicious cat"

Search the first public results page of Myinstants (sound, trending) or GIPHY (gif).
COUNTRY: two-letter code, e.g. ru. With a country, listed means the same sound
appears on that regional trending page now, not that it trends in your niche.
Only the query and optional country go online. Prints JSON; no media downloaded.`;

const base = 'https://www.myinstants.com';
const load = async (url, parser, search = false) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000), redirect: 'error' });
  if (search && response.status === 404 && (await response.text()).includes('<h2>No results for')) return false;
  if (!response.ok) throw Error(`${url}: HTTP ${response.status}`);
  await parser.transform(response).arrayBuffer();
  return true;
};

const sounds = async (url, chart) => {
  const items = new Map();
  let trending = false;
  const parser = new HTMLRewriter().on('meta[property="og:title"]', { element(el) {
    trending = el.getAttribute('content')?.includes('Trending Funny Sounds of ');
  }}).on('button.small-button[onclick]', { element(el) {
    const match = el.getAttribute('onclick').match(/^play\('(\/media\/sounds\/[^']+)',\s*'[^']+',\s*'([\w-]+)'/);
    if (!match) return;
    const [, path, id] = match;
    items.set(id, { id, title: el.getAttribute('title')?.replace(/^Play | sound$/g, ''), page: `${base}/en/instant/${id}/`, media: base + path });
  }});
  if (await load(url, parser, !chart) && (!items.size || (chart && !trending))) throw Error(`Unrecognized Myinstants page: ${url}`);
  return items;
};

const gifs = async url => {
  const items = new Map();
  let explore = false;
  const parser = new HTMLRewriter().on('h1', { text(chunk) { if (chunk.text.includes('Explore')) explore = true; } })
    .on('a[data-giphy-id] img[alt]', { element(el) {
      const id = el.getAttribute('src')?.match(/\/([a-zA-Z0-9]+)\/[^/]+\.gif(?:\?|$)/)?.[1];
      if (id) items.set(id, { id, title: el.getAttribute('alt'), page: `https://giphy.com/gifs/${id}`, media: `https://media.giphy.com/media/${id}/giphy.gif` });
    }});
  await load(url, parser);
  if (!explore) throw Error(`Unrecognized GIPHY page: ${url}`);
  return [...items.values()];
};

const main = async ([kind, raw, region, ...extra]) => {
  const query = raw?.trim();
  const country = (kind === 'trending' ? query : region)?.toLowerCase();
  if (!query || extra.length || !['sound', 'gif', 'trending'].includes(kind) || (kind !== 'sound' && region !== undefined) ||
      (country !== undefined && !/^[a-z]{2}$/.test(country))) throw Error(usage);
  if (kind === 'gif') {
    const slug = query.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
    if (!slug) throw Error('GIF query needs a letter or number');
    const source = `https://giphy.com/explore/${encodeURIComponent(slug)}`;
    return { source, items: await gifs(source) };
  }
  const chart = country && `${base}/en/index/${country}/`;
  const source = kind === 'trending' ? chart : `${base}/en/search/?${new URLSearchParams({ name: query })}`;
  const [results, listed] = await Promise.all([sounds(source, kind === 'trending'), kind === 'sound' && chart ? sounds(chart, true) : undefined]);
  const items = [...results.values()];
  if (listed) for (const item of items) item.listed = listed.has(item.id);
  return { source, chart, items };
};

const args = Bun.argv.slice(2);
if (!args.length || args[0] === '--help') console.log(usage);
else try {
  console.log(JSON.stringify({ ...await main(args), checkedAt: new Date().toISOString() }, null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
