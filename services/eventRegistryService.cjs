const serverConstants = require('../server/constants.cjs');
const { cleanArticles } = require('./rawArticleCleaner.cjs');
const { saveJsonToFile, sanitizeFileName } = require('../server/utils/fileStorage.cjs');
const { buildExcerpt } = require('../server/utils/text.cjs');

const EVENT_REGISTRY_ENDPOINT = 'https://eventregistry.org/api/v1/article/getArticles';
const EVENT_REGISTRY_API_KEY = process.env.EVENT_REGISTRY_API_KEY;

const pickLocalizedText = (value) => {
  if (!value) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'object') {
    if (typeof value.eng === 'string') return value.eng.trim();
    const candidateKey = Object.keys(value).find((key) => typeof value[key] === 'string' && value[key].trim().length > 0);
    if (candidateKey) return value[candidateKey].trim();
  }
  return '';
};

const coerceDate = (value) => {
  if (!value) return null;
  try {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  } catch (e) {
    return null;
  }
};

const normalizeArticle = (article) => {
  if (!article || typeof article !== 'object') return null;
  const title = pickLocalizedText(article.title || article.titleEng || article.titleShort) || 'Untitled article';
  const url = article.url || article.uri || null;
  const sourceName = pickLocalizedText(article.source?.title || article.source?.name || article.sourceTitle || article.source);
  const publishedAt = article.date || article.dateTime || article.published || article.publishDate || article.dateTimePub || null;
  const extractedBody = pickLocalizedText(article.body || article.bodyEng || article.bodyText);
  const fallbackBody = pickLocalizedText(article.summary || article.description || article.snippet);
  const body = extractedBody || fallbackBody;
  const authors = Array.isArray(article.authors) ? article.authors.map(author => pickLocalizedText(author.name || author)).filter(Boolean) : [];
  return {
    id: article.id || article.uri || null,
    title,
    url,
    sourceName,
    publishedAt,
    authors,
    body,
    fullText: extractedBody || null,
    excerpt: buildExcerpt(body),
    hasExtractedBody: Boolean(extractedBody),
    sentiment: typeof article.sentiment === 'number' ? article.sentiment : null,
    categories: Array.isArray(article.categories) ? article.categories.map(cat => pickLocalizedText(cat.label || cat)) : [],
    concepts: Array.isArray(article.concepts) ? article.concepts.map(concept => pickLocalizedText(concept.label || concept)) : [],
  };
};

const normalizeKeywords = (rawQuery) => {
  if (!rawQuery) return [];
  const cleaned = String(rawQuery)
    .replace(/[()]/g, ' ')
    .split(/\bOR\b/i)
    .map((segment) => segment.trim())
    .filter(Boolean)
    .map((segment) => segment.replace(/^"|"$/g, ''))
    .filter(Boolean);
  // De-duplicate while preserving order
  const seen = new Set();
  const deduped = [];
  for (const keyword of cleaned) {
    const key = keyword.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(keyword);
  }
  return deduped;
};

const buildRequestPayload = (query, opts = {}) => {
  const lookbackDays = Number.isFinite(opts.lookbackDays) ? opts.lookbackDays : serverConstants.EVENT_REGISTRY_LOOKBACK_DAYS || 7;
  const maxArticles = Number.isFinite(opts.maxEvents) ? opts.maxEvents : serverConstants.EVENT_REGISTRY_MAX_EVENTS || 25;
  const articlesPerRequest = Number.isFinite(opts.articlesPerEvent) ? Math.min(Math.max(opts.articlesPerEvent, 1), 100) : maxArticles;

  const now = new Date();
  const endDate = now.toISOString().split('T')[0];
  const startDate = new Date(now);
  startDate.setDate(startDate.getDate() - lookbackDays);
  const start = startDate.toISOString().split('T')[0];

  const keywords = Array.isArray(opts.keywords) && opts.keywords.length
    ? opts.keywords
    : normalizeKeywords(query);
  const keywordPayload = keywords.length > 1 ? keywords : (keywords[0] || query);

  const payload = {
    apiKey: EVENT_REGISTRY_API_KEY,
    action: 'getArticles',
    resultType: 'articles',
    keyword: keywordPayload,
    keywordOper: keywords.length > 1 ? 'or' : undefined,
    lang: ['eng'],
    keywordLoc: 'body,title',
    dataType: ['news'],
    dateStart: start,
    dateEnd: endDate,
    articlesPage: 1,
  articlesCount: articlesPerRequest,
    articlesSortBy: 'date',
    articlesSortByAsc: false,
    articleBodyLen: -1,
    articlesArticleBodyLen: -1,
    includeArticleTitle: true,
    includeArticleBasicInfo: true,
    includeArticleBody: true,
    includeArticleImage: false,
    includeArticleSentiment: true,
    includeArticleConcepts: true,
    includeArticleCategories: true,
    includeArticleLocation: true,
    includeArticleAuthors: true,
    includeArticleLinks: true,
  };

  if (lookbackDays === 7 || lookbackDays === 31) {
    payload.forceMaxDataTimeWindow = lookbackDays;
  }

  return payload;
};

const fetchEventIntelligence = async (topicQuery, opts = {}) => {
  if (!EVENT_REGISTRY_API_KEY) {
    throw new Error('EventRegistry API key not configured. Set EVENT_REGISTRY_API_KEY in the environment.');
  }

  const query = String(opts.query || topicQuery || '').replace(/\s+/g, ' ').trim();
  if (!query) {
    throw new Error('EventRegistry query cannot be empty.');
  }

  const keywords = normalizeKeywords(query);
  const payload = buildRequestPayload(query, { ...opts, keywords });
  const windowDays = (() => {
    const startTs = Date.parse(payload.dateStart);
    const endTs = Date.parse(payload.dateEnd);
    if (Number.isFinite(startTs) && Number.isFinite(endTs) && endTs >= startTs) {
      return Math.max(1, Math.round((endTs - startTs) / (1000 * 60 * 60 * 24)));
    }
    return null;
  })();
  const lookbackLabel = windowDays ? `${payload.dateStart} → ${payload.dateEnd} (${windowDays}d)` : `${payload.dateStart} → ${payload.dateEnd}`;
  console.log(`🗂️ Fetching EventRegistry articles for: "${query}" (lookback ${lookbackLabel})`);

  const response = await fetch(EVENT_REGISTRY_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: opts.signal,
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    throw new Error(`EventRegistry request failed (${response.status}): ${errorText.slice(0, 200)}`);
  }

  const data = await response.json();
  saveJsonToFile('eventregistry', `eventregistry_${Date.now()}_${sanitizeFileName(query)}.json`, data);

  if (data.error) {
    throw new Error(`EventRegistry error: ${data.error}`);
  }

  const rawArticles = Array.isArray(data.articles?.results)
    ? data.articles.results
    : Array.isArray(data.articles)
      ? data.articles
      : [];

  const normalizedArticles = rawArticles
    .map(normalizeArticle)
    .filter(Boolean)
    .slice(0, serverConstants.EVENT_REGISTRY_MAX_EVENTS || 25);

  const cleanedArticles = cleanArticles(normalizedArticles);

  try {
    saveJsonToFile('eventregistry_clean', `eventregistry_clean_${Date.now()}_${sanitizeFileName(query)}.json`, {
      query,
      generatedAt: new Date().toISOString(),
      articles: cleanedArticles,
    });
  } catch (e) {
    console.warn('⚠️ Failed to persist cleaned EventRegistry snapshot:', e && e.message ? e.message : e);
  }

  if (normalizedArticles.length === 0) {
    console.warn('⚠️ [EventRegistry] No articles returned for the specified query/time window. Check API query parameters.');
  }

  const nowMs = Date.now();
  const articleDates = normalizedArticles
    .map(article => coerceDate(article.publishedAt))
    .filter(Boolean);
  const articleAgeHours = articleDates.map(date => Math.max(0, (nowMs - date.getTime()) / (1000 * 60 * 60)));

  let newestArticleHours = null;
  let oldestArticleHours = null;
  if (articleAgeHours.length) {
    const freshest = Math.min(...articleAgeHours);
    const stalest = Math.max(...articleAgeHours);
    newestArticleHours = Number(freshest.toFixed(2));
    oldestArticleHours = Number(stalest.toFixed(2));
    console.log(`📊 [EventRegistry] Freshness metrics -> articles:${normalizedArticles.length}, newestHours:${newestArticleHours.toFixed(2)}, oldestHours:${oldestArticleHours.toFixed(2)}`);
  } else {
    console.log('📊 [EventRegistry] Freshness metrics -> no parsable publication dates for articles');
  }

  const articlesWithExtractedBody = normalizedArticles.filter(article => article.hasExtractedBody && article.fullText && article.fullText.trim().length > 0).length;
  const articlesWithAnyBody = normalizedArticles.filter(article => article.body && article.body.trim().length > 0).length;
  console.log(`📄 [EventRegistry] Extracted full text coverage -> ${articlesWithExtractedBody}/${normalizedArticles.length}`);
  console.log(`📄 [EventRegistry] Body coverage (including fallbacks) -> ${articlesWithAnyBody}/${normalizedArticles.length}`);

  const summaryText = normalizedArticles.length
    ? normalizedArticles
        .map((article, index) => {
          const lines = [
            `Article ${index + 1}: ${article.title}`,
            article.sourceName ? `Source: ${article.sourceName}` : null,
            article.publishedAt ? `Published: ${article.publishedAt}` : null,
            article.url ? `URL: ${article.url}` : null,
            article.excerpt ? `Excerpt: ${article.excerpt}` : null,
          ].filter(Boolean);
          return lines.join('\n');
        })
        .join('\n\n---\n\n')
    : 'No EventRegistry articles returned for the configured window.';

  const MAX_DIGEST_ARTICLES = 20;
  const digestArticles = cleanedArticles.slice(0, MAX_DIGEST_ARTICLES);
  let fullArticleDigest = digestArticles
    .map(article => {
      const lines = [
        `Article: ${article.title}`,
        article.url ? `URL: ${article.url}` : null,
        article.body ? `Body:\n${article.body}` : null,
      ].filter(Boolean);
      return lines.join('\n');
    })
    .join('\n\n---\n\n');

  if (normalizedArticles.length > digestArticles.length) {
    fullArticleDigest = `${fullArticleDigest}\n\n---\n\nNote: ${normalizedArticles.length - digestArticles.length} additional articles available in source data.`;
  }

  if (!fullArticleDigest) {
    fullArticleDigest = 'No EventRegistry articles returned for the configured window.';
  }

  const sources = normalizedArticles
    .filter(article => article && article.url && article.title)
    .map(article => ({
      web: {
        uri: article.url,
        title: article.title,
      },
    }));

  return {
    text: summaryText,
    sources,
    events: [],
    articles: normalizedArticles,
    cleanedArticles,
    fullArticleDigest,
    eventDigest: summaryText,
    metrics: {
      totalArticles: rawArticles.length,
      processedArticles: normalizedArticles.length,
      articlesWithBody: articlesWithAnyBody,
      articlesWithExtractedBody,
      newestArticleHours,
      oldestArticleHours,
    },
    meta: {
      lookbackDays: windowDays,
      articlesRequested: payload.articlesCount,
    },
  };
};

module.exports = { fetchEventIntelligence };
