// 03 🔄 Worker X | Case
// Node: Parse Feed
//
// Extracted from the workflow file so it can be read and diffed.
// The workflow is the source of truth - edit there, then re-export.

// ===================================================================
// Normalize Post
// One cleaner for both X sources.
//
// Input  - either raw RSS XML from the mirror feed or a Firecrawl
//          response containing `data.markdown`.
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
// Dedup key: numeric status id taken out of the canonical post URL.
// ===================================================================

const SOURCE = 'x';
const CANONICAL_HOST = 'https://x.com';
const DEFAULT_HANDLE = 'n8n_io';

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
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function stripHtml(value) {
  return String(value ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .trim();
}

function unescapeMarkdown(value) {
  return String(value ?? '')
    .replace(
      /\\([\\`*_{}[\]()#+\-.!>~|])/g,
      '$1',
    );
}

function statusIdFrom(url) {
  const found = String(url ?? '')
    .match(/\/status\/(\d+)/);

  return found
    ? found[1]
    : null;
}

function handleFrom(url) {
  const found = String(url ?? '')
    .match(/\/([^/]+)\/status\/\d+/);

  return found
    ? found[1]
    : DEFAULT_HANDLE;
}

function canonicalUrl(url) {
  const id = statusIdFrom(url);

  if (!id) {
    return '';
  }

  return (
    `${CANONICAL_HOST}/` +
    `${handleFrom(url)}/status/${id}`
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

function collectLinks(text) {
  const found =
    String(text ?? '')
      .match(/https?:\/\/[^\s<>")\]]+/g) ?? [];

  const cleaned = found
    .map(url => url.replace(/[)\].,]+$/, ''))
    .filter(url => !/\/status\/\d+/.test(url))
    .filter(url => !/\/pic\//.test(url));

  return [...new Set(cleaned)];
}

function cleanText(text) {
  return String(text ?? '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

// ---- common output shape -----------------------------------------

function normalize(raw, index) {
  const guid = statusIdFrom(raw.url);
  const itemText = cleanText(raw.text);

  return {
    // Common source contract
    source: SOURCE,
    guid,
    url: canonicalUrl(raw.url),
    item_text: itemText,
    posted: dayOf(raw.date),

    // Workflow metadata
    origin: raw.origin,
    postNumber: index + 1,
    publishedAt: isoOf(raw.date),

    // X-specific metadata
    account: raw.account || `@${DEFAULT_HANDLE}`,
    links: collectLinks(raw.text),
    likes: raw.likes,
    retweets: raw.retweets,
  };
}

// ---- source-specific extraction ---------------------------------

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

    const title = tag('title')
      .replace(/^Pinned:\s*/i, '');

    return {
      origin: 'mirror_feed',
      url: tag('link'),
      account: tag('dc:creator'),
      date: tag('pubDate'),
      text: title || stripHtml(tag('description')),
      likes: null,
      retweets: null,
    };
  });
}

function extractFromMarkdown(markdown) {
  const text = unescapeMarkdown(markdown);

  const blocks = text
    .split(/\n#{2,3}\s+\d+\.\s*Post\s*\n/)
    .slice(1);

  return blocks.map(block => {
    const url = block.match(
      /URL:\s*\[[^\]]*\]\(([^)]+)\)/i,
    );

    const posted = block.match(
      /Posted:\s*(\S+)/i,
    );

    const likes = block.match(
      /Likes:\s*([\d,]+)/i,
    );

    const retweets = block.match(
      /Retweets:\s*([\d,]+)/i,
    );

    const body = block
      .split('\n')
      .filter(line =>
        line.trimStart().startsWith('>'),
      )
      .map(line =>
        line.replace(/^\s*>\s?/, ''),
      )
      .join('\n');

    const count = match =>
      match
        ? Number(match[1].replace(/,/g, ''))
        : null;

    return {
      origin: 'scraped_page',
      url: url ? url[1].trim() : '',
      account: '',
      date: posted ? posted[1] : '',
      text: body,
      likes: count(likes),
      retweets: count(retweets),
    };
  });
}

// ---- detect, extract, normalize ----------------------------------

const raws = [];
let recognised = null;

for (const item of $input.all()) {
  const json = item.json ?? {};

  const markdown =
    json?.data?.markdown ??
    json?.markdown;

  const xml =
    typeof json.data === 'string'
      ? json.data
      : json.body ?? json.text ?? json.xml ?? '';

  if (
    typeof markdown === 'string' &&
    markdown.includes('Latest Posts')
  ) {
    recognised = 'scraped page';
    raws.push(
      ...extractFromMarkdown(markdown),
    );
  } else if (
    typeof xml === 'string' &&
    xml.includes('<rss')
  ) {
    recognised = 'RSS feed';
    raws.push(...extractFromRss(xml));
  }
}

if (recognised === null) {
  throw new Error(
    'Normalize Post: the answer was neither an RSS feed nor a scraped profile page. ' +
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
    `Normalize Post: a ${recognised} arrived but contained no posts. ` +
    'The source answered and the shape was right, so this is a problem at the source, not here.',
  );
}

const posts = raws
  .map(normalize)
  .filter(post => post.guid !== null);

const skipped = raws.length - posts.length;

if (posts.length === 0) {
  throw new Error(
    `Normalize Post: ${raws.length} post(s) parsed but none carried a status id in the URL. ` +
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