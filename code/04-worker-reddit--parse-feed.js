// 04 🔄 Worker Reddit | Case
// Node: Parse Feed
//
// Extracted from the workflow file so it can be read and diffed.
// The workflow is the source of truth - edit there, then re-export.

// ===================================================================
// Cleaner
// One cleaner for both Reddit sources.
//
// Input  - either the items the RSS Read node already parsed from
//          reddit.com/r/n8n/new/.rss, or the raw XML the mirror feed
//          returns as a string in `data`. The node detects which.
//
// Output core contract:
//   source
//   guid
//   url
//   item_text
//   posted
//
// The same storage contract is used by Reddit, X and Releases.
//
// Dedup key: `guid` = 't3_' + the post id taken out of the permalink.
// ===================================================================

const SOURCE = 'reddit';
const SUBREDDIT_HOST = 'https://www.reddit.com';

// ---- shared helpers ----------------------------------------------

function decodeEntities(value) {
  return String(value ?? '')
    .replace(/<!\[CDATA\[/g, '')
    .replace(/\]\]>/g, '')
    .replace(
      /&#x([0-9a-f]+);/gi,
      (_, hex) => String.fromCodePoint(parseInt(hex, 16)),
    )
    .replace(
      /&#(\d+);/g,
      (_, dec) => String.fromCodePoint(Number(dec)),
    )
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function stripHtml(value) {
  return String(value ?? '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<[^>]+>/g, '')
    .trim();
}

function postIdFrom(url) {
  const found = String(url ?? '').match(/\/comments\/([a-z0-9]+)/i);
  return found ? found[1] : null;
}

function canonicalUrl(url) {
  const id = postIdFrom(url);

  if (!id) {
    return '';
  }

  const slug = String(url).match(
    /\/comments\/[a-z0-9]+\/([^/?#]+)/i,
  );

  return (
    `${SUBREDDIT_HOST}/r/n8n/comments/${id}/` +
    `${slug ? slug[1] + '/' : ''}`
  );
}

function toDate(value) {
  if (!value) {
    return null;
  }

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? null
    : date;
}

function dayOf(value) {
  const date = toDate(value);

  return date
    ? date.toISOString().slice(0, 10)
    : null;
}

function isoOf(value) {
  const date = toDate(value);

  return date
    ? date.toISOString()
    : null;
}

function stripFooters(text) {
  let out = String(text ?? '')
    .replace(/\(Feed generated with[\s\S]*$/i, '')
    .replace(/\[link\]\s*\[comments\]/gi, '');

  const cut = out.toLowerCase().lastIndexOf('submitted by');

  if (cut > -1) {
    out = out.slice(0, cut);
  }

  return out;
}

function collectLinks(html) {
  const source = String(html ?? '');

  const hrefs = [
    ...source.matchAll(/href\s*=\s*["']([^"']+)["']/gi),
  ].map(match => match[1]);

  const bare =
    source.match(/https?:\/\/[^\s<>")\]]+/g) ?? [];

  const cleaned = [...hrefs, ...bare]
    .map(url => url.replace(/[)\].,]+$/, ''))
    .filter(url => !/\/comments\/[a-z0-9]+/i.test(url))
    .filter(url => !/reddit\.com\/(user|gallery)\//i.test(url))
    .filter(url => !/(preview|i)\.redd\.it/i.test(url))
    .filter(url => !/fetchrss\.com/i.test(url));

  return [...new Set(cleaned)];
}

function cleanText(text) {
  return stripFooters(text)
    .replace(/[ \t]+/g, ' ')
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// ---- common output shape -----------------------------------------

function normalize(raw, index) {
  const id = postIdFrom(raw.url);
  const itemText = cleanText(raw.text);

  return {
    // Common source contract
    source: SOURCE,
    guid: id ? `t3_${id}` : null,
    url: canonicalUrl(raw.url),
    item_text: itemText,
    posted: dayOf(raw.date),

    // Workflow metadata
    origin: raw.origin,
    postNumber: index + 1,
    publishedAt: isoOf(raw.date),

    // Reddit-specific metadata
    title: decodeEntities(raw.title).trim(),
    author: String(raw.author ?? '').trim(),
    links: collectLinks(raw.html || raw.text),
  };
}

// ---- source-specific extraction ---------------------------------

function extractFromParsedItems(items) {
  return items.map(json => ({
    origin: 'reddit_feed',
    url: json.link,
    title: json.title,
    author: json.author ?? json.creator,
    date: json.isoDate || json.pubDate,
    html: json.content,
    text: json.contentSnippet
      ? decodeEntities(json.contentSnippet)
      : stripHtml(decodeEntities(json.content)),
  }));
}

function extractFromRss(xml) {
  const blocks = String(xml)
    .split('<item>')
    .slice(1)
    .map(block => block.split('</item>')[0]);

  return blocks.map(block => {
    const tag = name => {
      const found = block.match(
        new RegExp(
          `<${name}[^>]*>([\\s\\S]*?)</${name}>`,
          'i',
        ),
      );

      return found
        ? decodeEntities(found[1]).trim()
        : '';
    };

    return {
      origin: 'fetchrss_mirror',
      url: tag('link'),
      title: tag('title'),
      author: tag('dc:creator'),
      date: tag('pubDate'),
      html: tag('description'),
      text: stripHtml(tag('description')),
    };
  });
}

// ---- detect, extract, normalize ----------------------------------

const parsedItems = [];
const raws = [];
let recognised = null;

for (const item of $input.all()) {
  const json = item.json ?? {};

  const xml =
    typeof json.data === 'string'
      ? json.data
      : json.body ?? json.text ?? json.xml ?? '';

  if (
    typeof xml === 'string' &&
    xml.includes('<rss')
  ) {
    recognised = 'mirror feed';
    raws.push(...extractFromRss(xml));
  } else if (
    json.link &&
    (json.title || json.contentSnippet)
  ) {
    recognised = 'Reddit feed';
    parsedItems.push(json);
  }
}

if (parsedItems.length > 0) {
  raws.push(...extractFromParsedItems(parsedItems));
}

if (recognised === null) {
  throw new Error(
    'Cleaner: the answer was neither the Reddit feed nor the mirror feed. ' +
    'Fields seen: ' +
    JSON.stringify(
      $input.all().map(item =>
        Object.keys(item.json ?? {}),
      ),
    ),
  );
}

if (raws.length === 0) {
  throw new Error(
    `Cleaner: the ${recognised} arrived but contained no posts. ` +
    'The source answered and the shape was right, so this is a problem at the source, not here.',
  );
}

const posts = raws
  .map(normalize)
  .filter(post => post.guid !== null);

const skipped = raws.length - posts.length;

if (posts.length === 0) {
  throw new Error(
    `Cleaner: ${raws.length} post(s) parsed but none carried an id in the permalink. ` +
    'Nothing can be de-duplicated, so the run stops instead of writing rows without a key.',
  );
}

return posts.map((post, index) => ({
  json: {
    ...post,
    postNumber: index + 1,
    skippedWithoutId: skipped,
  },
}));