// Runtime configuration
const NEWS_API_KEY = process.env.NEWS_API_KEY;
const serverConstants = require('../server/constants.cjs');

// Shared utilities
const { cleanArticles } = require('./rawArticleCleaner.cjs');
const { buildExcerpt } = require('../server/utils/text.cjs');
const { rateLimitedGenerateContent } = require('../server/genai/client.cjs');
const { extractBatch } = require('./articleExtractor.cjs');
const {
  buildFilterContext,
  recordReasons,
  shouldRejectPreExtraction,
  shouldRejectPostExtraction,
  buildDuplicateSignature,
  updateQualityStats,
} = require('./googleSearch/quality.cjs');

const FLASH_MODEL = serverConstants.FLASH_MODEL;

const resolveEnvBoolean = (rawValue, fallback) => {
  if (rawValue == null) return fallback;
  const normalized = String(rawValue).trim().toLowerCase();
  if (['true', '1', 'yes'].includes(normalized)) return true;
  if (['false', '0', 'no'].includes(normalized)) return false;
  return fallback;
};

const selectTopArticles = async (articles, topicQuery, opts = {}) => {
  const signal = opts && opts.signal;

  if (articles.length <= 5) {
    return articles;
  }

  const articlesText = articles
    .map(
      (article, index) => `
Article ${index + 1}:
Title: ${article.title}
Source: ${article.source?.name || 'Unknown'}
Published: ${article.publishedAt || 'N/A'}
Description: ${article.description || 'N/A'}
URL: ${article.url || 'N/A'}
      `.trim()
    )
    .join('\n\n---\n\n');

  const prompt = `
You are a senior B2B technology analyst. You have received ${articles.length} recent news articles about: "${topicQuery}"

**Your Task:**
Analyze all the articles and select the TOP 5 most important/relevant articles based on:
1. Recency
2. Relevance to current B2B ecommerce trends
3. Impact for businesses and market dynamics
4. Novelty of insight

Return ONLY a JSON array of the indices (0-based) of the top articles, ordered by importance.

Articles:
${articlesText}

Output format example: [2, 0, 5, 7, 1]
`;

  try {
    const response = await rateLimitedGenerateContent({
      model: FLASH_MODEL,
      contents: prompt,
      config: {},
      signal,
    });

    const indicesText = response.text.trim().replace(/^```json\s*|```\s*$/g, '');
    const selectedIndices = JSON.parse(indicesText);
    if (!Array.isArray(selectedIndices)) {
      throw new Error('Invalid response format from article selection');
    }

    return selectedIndices
      .slice(0, 5)
      .map((index) => articles[index])
      .filter(Boolean);
  } catch (error) {
    console.error('[NewsAPI] Gemini ranking failed, falling back to the first 5 articles:', error && error.message ? error.message : error);
    return articles.slice(0, 5);
  }
};

const buildFilteringMetrics = (filterContext) => {
  const accepted = filterContext.quality?.accepted || 0;
  const averageRelevance = accepted
    ? Number((filterContext.quality.totalRelevance / accepted).toFixed(3))
    : null;

  return {
    preFiltered: filterContext.metrics?.pre?.total || 0,
    preFilterReasons: filterContext.metrics?.pre?.byReason || {},
    postFiltered: filterContext.metrics?.post?.total || 0,
    postFilterReasons: filterContext.metrics?.post?.byReason || {},
    duplicateFiltered: filterContext.metrics?.duplicates?.total || 0,
    duplicateReasons: filterContext.metrics?.duplicates?.byReason || {},
    accepted,
    averageRelevance,
    minRelevance: filterContext.quality?.minRelevance ?? null,
    maxRelevance: filterContext.quality?.maxRelevance ?? null,
  };
};

const searchNews = async (query, opts = {}) => {
  const signal = opts && opts.signal;
  const filterOverrides = opts.filterOverrides || opts.filterConfig;
  const filterContext = buildFilterContext(query, filterOverrides);

  const checkAbort = () => {
    if (signal && signal.aborted) {
      const abortError = new Error('Aborted');
      abortError.name = 'AbortError';
      throw abortError;
    }
  };

  console.log(`[NewsAPI] Fetching news for "${query}"`);

  const fromDate = (() => {
    const lookback = new Date();
    lookback.setDate(lookback.getDate() - 7);
    return lookback.toISOString().split('T')[0];
  })();

  const params = new URLSearchParams({
    q: query,
    from: fromDate,
    sortBy: 'publishedAt',
    language: 'en',
    apiKey: NEWS_API_KEY,
    pageSize: String(serverConstants.NEWSAPI_PAGE_SIZE),
  });

  const apiUrl = `https://newsapi.org/v2/everything?${params.toString()}`;

  try {
    checkAbort();
    const res = await fetch(apiUrl, { signal });
    if (!res.ok) {
      console.error(`[NewsAPI] Request failed with HTTP ${res.status}`);
      return { text: `NewsAPI request failed (${res.status}).`, sources: [] };
    }

    const data = await res.json();
    if (!Array.isArray(data?.articles) || data.articles.length === 0) {
      return {
        text: `No NewsAPI articles available for "${query}".`,
        sources: [],
        articles: [],
        cleanedArticles: [],
        fullArticleDigest: 'No NewsAPI articles available for the selected query.',
        metrics: {
          totalArticles: 0,
          processedArticles: 0,
          articlesWithBody: 0,
          articlesWithExtractedBody: 0,
          newestArticleHours: null,
          oldestArticleHours: null,
          filtering: buildFilteringMetrics(filterContext),
        },
        meta: {
          initialArticles: 0,
          selectedArticles: 0,
        },
      };
    }

    const rawArticles = data.articles;
    const filteredArticles = [];
    let preFilteredCount = 0;

    for (const article of rawArticles) {
      const snippet = article?.description || article?.content || '';
      const preEvaluation = shouldRejectPreExtraction(
        {
          title: article?.title || '',
          snippet,
          url: article?.url || '',
        },
        filterContext.config,
        filterContext.queryTokens,
      );

      if (preEvaluation.reject) {
        preFilteredCount += 1;
        recordReasons(filterContext.metrics?.pre, preEvaluation.reasons);
        continue;
      }

      const signature = buildDuplicateSignature({
        url: article?.url,
        title: article?.title,
        body: snippet,
      });
      const duplicateState = filterContext.duplicateState;
      if (signature.urlKey && duplicateState.urlKeys.has(signature.urlKey)) {
        recordReasons(filterContext.metrics?.duplicates, ['duplicate_url']);
        continue;
      }
      if (signature.titleKey && duplicateState.titleKeys.has(signature.titleKey)) {
        recordReasons(filterContext.metrics?.duplicates, ['duplicate_title']);
        continue;
      }
      if (signature.bodyFingerprint && duplicateState.bodyFingerprints.has(signature.bodyFingerprint)) {
        recordReasons(filterContext.metrics?.duplicates, ['duplicate_body']);
        continue;
      }

      if (signature.urlKey) duplicateState.urlKeys.add(signature.urlKey);
      if (signature.titleKey) duplicateState.titleKeys.add(signature.titleKey);
      if (signature.bodyFingerprint) duplicateState.bodyFingerprints.add(signature.bodyFingerprint);

      filteredArticles.push(article);
    }

    if (preFilteredCount > 0) {
      console.log(`[NewsAPI] Pre-filter removed ${preFilteredCount} low-quality candidates`);
    }

    if (!filteredArticles.length) {
      return {
        text: `No suitable NewsAPI articles found for "${query}".`,
        sources: [],
        articles: [],
        cleanedArticles: [],
        fullArticleDigest: 'No NewsAPI articles available for the selected query.',
        metrics: {
          totalArticles: rawArticles.length,
          processedArticles: 0,
          articlesWithBody: 0,
          articlesWithExtractedBody: 0,
          newestArticleHours: null,
          oldestArticleHours: null,
          filtering: buildFilteringMetrics(filterContext),
        },
        meta: {
          initialArticles: rawArticles.length,
          selectedArticles: 0,
        },
      };
    }

    checkAbort();
    const topArticles = await selectTopArticles(filteredArticles, query, { signal });
    console.log(`[NewsAPI] Selected ${topArticles.length} top articles after ranking`);

    const enableFullTextExtraction = resolveEnvBoolean(
      typeof process !== 'undefined' && process.env ? process.env.NEWSAPI_ENABLE_FULL_TEXT_EXTRACTION : null,
      Boolean(serverConstants.NEWSAPI_ENABLE_FULL_TEXT_EXTRACTION),
    );

    if (enableFullTextExtraction && topArticles.length) {
      try {
        checkAbort();
        const extractionResults = await extractBatch(topArticles, { concurrency: 3, minLength: 300, signal });
        const lookup = new Map(extractionResults.map((result) => [result?.url, result]));
        topArticles.forEach((article) => {
          const extraction = lookup.get(article?.url);
          if (!extraction) return;
          article.extractorMeta = extraction.extractorMeta;
          if (extraction.extractorMeta?.status === 'ok') {
            article.fullText = extraction.fullText;
          }
        });
      } catch (error) {
        console.error('[NewsAPI] Full text extraction failed:', error && error.message ? error.message : error);
      }
    }

    const nowMs = Date.now();
    const structuredArticles = [];

    for (const article of topArticles) {
      const extractedFullText = typeof article?.fullText === 'string' ? article.fullText.trim() : '';
      const fallbackBody = article?.content || article?.description || '';
      const bodyText = extractedFullText || fallbackBody;

      const postEvaluation = shouldRejectPostExtraction(
        {
          title: article?.title || '',
          snippet: article?.description || '',
          fullText: extractedFullText,
          body: bodyText,
          url: article?.url || '',
        },
        filterContext.config,
        filterContext.queryTokens,
      );

      if (postEvaluation.reject) {
        recordReasons(filterContext.metrics?.post, postEvaluation.reasons);
        continue;
      }

      updateQualityStats(filterContext.quality, postEvaluation.relevanceScore);

      structuredArticles.push({
        title: article?.title || 'Untitled article',
        url: article?.url || null,
        sourceName: article?.source?.name || null,
        publishedAt: article?.publishedAt || null,
        fullText: extractedFullText || null,
        body: bodyText,
        excerpt: buildExcerpt(bodyText),
        hasExtractedBody: article?.extractorMeta?.status === 'ok',
        extractorMeta: article?.extractorMeta || null,
        quality: {
          wordCount: postEvaluation.wordCount,
          uniqueWordCount: postEvaluation.uniqueWordCount,
          relevanceScore: Number(postEvaluation.relevanceScore.toFixed(3)),
          promoMatches: postEvaluation.promoMatches,
        },
      });
    }

    const cleanedArticles = cleanArticles(structuredArticles);

    const publishedDates = structuredArticles
      .map((article) => {
        try {
          return article.publishedAt ? new Date(article.publishedAt) : null;
        } catch {
          return null;
        }
      })
      .filter(Boolean);

    let newestArticleHours = null;
    let oldestArticleHours = null;
    if (publishedDates.length) {
      const ages = publishedDates.map((date) => Math.max(0, (nowMs - date.getTime()) / (1000 * 60 * 60)));
      newestArticleHours = Number(Math.min(...ages).toFixed(2));
      oldestArticleHours = Number(Math.max(...ages).toFixed(2));
    }

    const articlesWithFullText = structuredArticles.filter((article) => article.hasExtractedBody).length;
    const articlesWithAnyBody = structuredArticles.filter((article) => article.body && article.body.trim().length > 0).length;

    let fullArticleDigest = cleanedArticles
      .map((article, index) => {
        const lines = [
          `Article ${index + 1}: ${article.title}`,
          article.url ? `URL: ${article.url}` : null,
          article.body ? `Body:\n${article.body}` : null,
        ].filter(Boolean);
        return lines.join('\n');
      })
      .join('\n\n---\n\n');

    if (!fullArticleDigest) {
      fullArticleDigest = 'No NewsAPI articles available for the selected query.';
    }

    const sources = structuredArticles
      .filter((article) => article.url && article.title)
      .map((article) => ({
        web: {
          uri: article.url,
          title: article.title,
        },
      }));

    return {
      text: fullArticleDigest,
      sources,
      articles: structuredArticles,
      cleanedArticles,
      fullArticleDigest,
      metrics: {
        totalArticles: rawArticles.length,
        processedArticles: structuredArticles.length,
        articlesWithBody: articlesWithAnyBody,
        articlesWithExtractedBody: articlesWithFullText,
        newestArticleHours,
        oldestArticleHours,
        filtering: buildFilteringMetrics(filterContext),
      },
      meta: {
        initialArticles: rawArticles.length,
        selectedArticles: structuredArticles.length,
      },
    };
  } catch (error) {
    console.error('[NewsAPI] Failed to fetch:', error && error.message ? error.message : error);
    return { text: 'An unexpected error occurred while fetching from NewsAPI.', sources: [] };
  }
};

module.exports = { searchNews };
