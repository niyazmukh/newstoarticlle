const { sleep } = require('../../server/utils/async.cjs');
const { buildExcerpt } = require('../../server/utils/text.cjs');
const { extractBatch } = require('../articleExtractor.cjs');
const { cleanArticles } = require('../rawArticleCleaner.cjs');
const { isLikelyNewsArticle } = require('./newsFilter.cjs');
const { formatSearchResults, performSearch } = require('./client.cjs');
const {
  resolveSearchPublication,
  resolveExtractionPublication,
  coercePublication,
} = require('./publication.cjs');
const {
  DEFAULT_GOOGLE_RECENCY_DAYS,
  DAYS_IN_MS,
  HOURS_IN_MS,
} = require('./constants.cjs');
const {
  buildFilterContext,
  shouldRejectPreExtraction,
  shouldRejectPostExtraction,
  buildDuplicateSignature,
  recordReasons,
  updateQualityStats,
} = require('./quality.cjs');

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

const buildEmptyResponse = (filterContext) => ({
  searchResponse: null,
  formattedResults: [],
  articles: [],
  cleanedArticles: [],
  fullArticleDigest: 'No Google search articles returned for the configured query.',
  sources: [],
  metrics: {
    totalArticles: 0,
    processedArticles: 0,
    articlesWithBody: 0,
    articlesWithExtractedBody: 0,
    newestArticleHours: null,
    oldestArticleHours: null,
    removedForRecency: 0,
    articlesWithoutPublishDate: 0,
    filtering: buildFilteringMetrics(filterContext),
  },
  removedArticles: [],
  meta: null,
});

const processExtractedArticles = (query, pairedResults, options) => {
  const { filterContext, minFullBodyArticles = 20, recencyWindowDays } = options;

  const recencyDays = Number.isFinite(recencyWindowDays) && recencyWindowDays > 0
    ? recencyWindowDays
    : DEFAULT_GOOGLE_RECENCY_DAYS;
  const nowMs = Date.now();
  const recencyCutoffMs = Number.isFinite(recencyDays) && recencyDays > 0
    ? nowMs - recencyDays * DAYS_IN_MS
    : null;

  const articles = [];
  const removedArticles = [];
  const formattedResults = [];
  let articlesWithExtractedBody = 0;
  let articlesWithAnyBody = 0;
  let newestArticleHours = null;
  let oldestArticleHours = null;
  let articlesWithoutPublishDate = 0;

  for (const pair of pairedResults) {
    const { formatted, raw, extraction } = pair;
    if (!formatted) {
      continue;
    }

    const extractionBody = typeof extraction?.fullText === 'string' ? extraction.fullText.trim() : '';
    const hasExtractedBody = Boolean(extractionBody && extraction?.extractorMeta?.status === 'ok');
    const body = hasExtractedBody ? extractionBody : (formatted.snippet || '');

    const searchPublication = resolveSearchPublication(raw, formatted);
    const extractionPublication = resolveExtractionPublication(extraction);
    const publication = coercePublication(searchPublication, extractionPublication);
    const bestPublication = publication.best;
    const publishedAtIso = bestPublication ? bestPublication.iso : null;
    const ageHours = bestPublication
      ? Number.parseFloat(((nowMs - bestPublication.date.getTime()) / HOURS_IN_MS).toFixed(2))
      : null;

    if (bestPublication && recencyCutoffMs != null && bestPublication.date.getTime() < recencyCutoffMs) {
      if (articlesWithExtractedBody >= minFullBodyArticles) {
        removedArticles.push({
          title: formatted.title || formatted.link || 'Untitled result',
          url: formatted.link,
          publishDate: publishedAtIso,
          publishSource: bestPublication.source || null,
          publishAgeHours: ageHours,
          filteredReason: 'too_old',
        });
        continue;
      }
    }

    const postEvaluation = shouldRejectPostExtraction(
      {
        title: formatted.title,
        snippet: formatted.snippet,
        fullText: extractionBody,
        body,
        url: formatted.link,
      },
      filterContext.config,
      filterContext.queryTokens,
    );

    if (postEvaluation.reject) {
      recordReasons(filterContext.metrics?.post, postEvaluation.reasons);
      removedArticles.push({
        title: formatted.title || formatted.link || 'Untitled result',
        url: formatted.link,
        publishDate: publishedAtIso,
        publishSource: bestPublication ? bestPublication.source || null : null,
        publishAgeHours: ageHours,
        filteredReason: 'quality_filter',
        filterDetails: postEvaluation.reasons,
      });
      continue;
    }

    updateQualityStats(filterContext.quality, postEvaluation.relevanceScore);

    if (hasExtractedBody) {
      articlesWithExtractedBody += 1;
    }
    if (body && body.trim()) {
      articlesWithAnyBody += 1;
    }

    if (!bestPublication) {
      articlesWithoutPublishDate += 1;
    } else if (ageHours != null) {
      if (newestArticleHours == null || ageHours < newestArticleHours) {
        newestArticleHours = ageHours;
      }
      if (oldestArticleHours == null || ageHours > oldestArticleHours) {
        oldestArticleHours = ageHours;
      }
    }

    const article = {
      id: extraction?.extractorMeta?.url || formatted.link,
      title: formatted.title || formatted.link || 'Untitled result',
      url: formatted.link,
      sourceName: formatted.displayLink || null,
      publishedAt: publishedAtIso,
      snippet: formatted.snippet || '',
      searchPosition: typeof formatted._rawIndex === 'number' ? formatted._rawIndex + 1 : null,
      searchMetadata: {
        htmlSnippet: formatted.htmlSnippet || '',
        displayLink: formatted.displayLink || '',
        publicationSource: bestPublication ? bestPublication.source : null,
        publicationRaw: bestPublication ? bestPublication.raw : null,
        publicationProvenance: bestPublication ? bestPublication.provenance : null,
      },
      fullText: hasExtractedBody ? extractionBody : null,
      body,
      excerpt: buildExcerpt(body),
      hasExtractedBody,
      extractorMeta: extraction?.extractorMeta || null,
      extractionPublicationMetadata: extraction?.publicationMetadata || null,
      freshness: {
        status: bestPublication ? 'fresh' : 'unknown',
        ageHours,
        recencyWindowHours: Number.isFinite(recencyDays) ? recencyDays * 24 : null,
      },
      quality: {
        wordCount: postEvaluation.wordCount,
        uniqueWordCount: postEvaluation.uniqueWordCount,
        relevanceScore: Number(postEvaluation.relevanceScore.toFixed(3)),
        promoMatches: postEvaluation.promoMatches,
      },
    };

    articles.push(article);
    const sanitized = { ...formatted };
    delete sanitized._rawIndex;
    formattedResults.push(sanitized);
  }

  const cleanedArticles = cleanArticles(articles);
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
    fullArticleDigest = 'No Google search articles returned for the configured query.';
  }

  const sources = articles
    .filter((article) => article.url && article.title)
    .map((article) => ({
      web: {
        uri: article.url,
        title: article.title,
      },
    }));

  const metrics = {
    totalArticles: pairedResults.length,
    processedArticles: articles.length,
    articlesWithBody: articlesWithAnyBody,
    articlesWithExtractedBody,
    newestArticleHours: newestArticleHours == null ? null : Number(newestArticleHours.toFixed(2)),
    oldestArticleHours: oldestArticleHours == null ? null : Number(oldestArticleHours.toFixed(2)),
    removedForRecency: removedArticles.filter((item) => item.filteredReason === 'too_old').length,
    articlesWithoutPublishDate,
    filtering: buildFilteringMetrics(filterContext),
  };

  return {
    searchResponse: null,
    formattedResults,
    articles,
    cleanedArticles,
    fullArticleDigest,
    sources,
    metrics,
    removedArticles,
    meta: {
      query,
      generatedAt: new Date().toISOString(),
    },
  };
};

const applyPreExtractionFilters = (pairs, filterContext, filteredOutRecords) => {
  const accepted = [];
  const duplicateState = filterContext.duplicateState;

  for (const pair of pairs) {
    const snippet = pair.formatted?.snippet || '';
    const evaluation = shouldRejectPreExtraction(
      {
        title: pair.formatted?.title || '',
        snippet,
        url: pair.formatted?.link || '',
      },
      filterContext.config,
      filterContext.queryTokens,
    );

    if (evaluation.reject) {
      recordReasons(filterContext.metrics?.pre, evaluation.reasons);
      filteredOutRecords.push({
        url: pair.formatted?.link,
        title: pair.formatted?.title,
        reason: 'pre_filter',
        details: evaluation.reasons,
      });
      continue;
    }

    const signature = buildDuplicateSignature({
      url: pair.formatted?.link,
      title: pair.formatted?.title,
      body: snippet,
    });

    let duplicateReason = null;
    if (signature.urlKey && duplicateState.urlKeys.has(signature.urlKey)) {
      duplicateReason = 'duplicate_url';
    } else if (signature.titleKey && duplicateState.titleKeys.has(signature.titleKey)) {
      duplicateReason = 'duplicate_title';
    } else if (signature.bodyFingerprint && duplicateState.bodyFingerprints.has(signature.bodyFingerprint)) {
      duplicateReason = 'duplicate_body';
    }

    if (duplicateReason) {
      recordReasons(filterContext.metrics?.duplicates, [duplicateReason]);
      filteredOutRecords.push({
        url: pair.formatted?.link,
        title: pair.formatted?.title,
        reason: duplicateReason,
      });
      continue;
    }

    if (signature.urlKey) duplicateState.urlKeys.add(signature.urlKey);
    if (signature.titleKey) duplicateState.titleKeys.add(signature.titleKey);
    if (signature.bodyFingerprint) duplicateState.bodyFingerprints.add(signature.bodyFingerprint);

    accepted.push(pair);
  }

  return accepted;
};

const fetchSearchArticles = async (query, options = {}) => {
  const {
    searchResponse: providedResponse,
    formattedResults: providedFormatted,
    signal,
    minLength = 300,
    concurrency = 3,
    minFullBodyArticles = 20,
    batchSize = 10,
  } = options;

  const filterContext = options.filterContext || buildFilterContext(query, options.filterOverrides || options.filterConfig);
  const filteredOutRecords = [];

  const handlePairs = async (pairs) => {
    if (!pairs.length) {
      return buildEmptyResponse(filterContext);
    }

    const acceptedPairs = applyPreExtractionFilters(pairs, filterContext, filteredOutRecords);
    if (!acceptedPairs.length) {
      return buildEmptyResponse(filterContext);
    }

    let extractionResults = [];
    try {
      extractionResults = await extractBatch(
        acceptedPairs.map((entry) => ({
          url: entry.formatted?.link,
          title: entry.formatted?.title,
        })),
        { concurrency, minLength },
      );
    } catch (error) {
      console.error('[GoogleSearch] Article extraction failed:', error && error.message ? error.message : error);
      extractionResults = acceptedPairs.map((entry) => ({
        url: entry.formatted?.link,
        extractorMeta: {
          url: entry.formatted?.link,
          status: 'failed',
          statusMessage: error && error.message ? error.message : String(error),
        },
      }));
    }

    acceptedPairs.forEach((pair, index) => {
      pair.extraction = extractionResults[index];
    });

    return processExtractedArticles(query, acceptedPairs, {
      filterContext,
      minFullBodyArticles,
      recencyWindowDays: options.recencyWindowDays,
    });
  };

  if (providedResponse || providedFormatted) {
    const response = providedResponse || {};
    const rawItems = Array.isArray(response.items) ? response.items : [];
    const formatted = Array.isArray(providedFormatted) && providedFormatted.length
      ? providedFormatted
      : formatSearchResults(response);

    const pairs = formatted
      .filter((result) => result && result.link)
      .map((result) => ({
        formatted: result,
        raw: typeof result._rawIndex === 'number' ? rawItems[result._rawIndex] : null,
      }));

    return handlePairs(pairs);
  }

  const maxResults = Math.min(Math.max(1, options.maxResults || options.num || 100), 100);
  const allPairs = [];
  let fullBodyCount = 0;
  let totalFetched = 0;
  let startIndex = 1;

  while (fullBodyCount < minFullBodyArticles && totalFetched < maxResults) {
    const remaining = maxResults - totalFetched;
    const requestSize = Math.min(batchSize, remaining);

    const searchResponse = await performSearch(query, {
      num: requestSize,
      start: startIndex,
      dateRestrict: options.dateRestrict,
      safe: options.safe,
      lr: options.lr,
      gl: options.gl,
      sort: options.sort,
      signal,
    }).catch((error) => {
      console.error('[GoogleSearch] API batch failed:', error && error.message ? error.message : error);
      return null;
    });

    if (!searchResponse) {
      break;
    }

    const items = Array.isArray(searchResponse.items) ? searchResponse.items : [];
    totalFetched += items.length;
    if (!items.length) {
      break;
    }

    const formattedBatch = formatSearchResults(searchResponse);
    let pairs = formattedBatch
      .filter((result) => result && result.link)
      .map((result) => ({
        formatted: result,
        raw: typeof result._rawIndex === 'number' ? items[result._rawIndex] : null,
      }));

    if (options.filterNewsOnly) {
      pairs = pairs.filter((pair) => {
        const isNews = isLikelyNewsArticle(pair.formatted.link);
        if (!isNews) {
          filteredOutRecords.push({
            url: pair.formatted.link,
            title: pair.formatted.title,
            reason: 'non_news_url',
          });
        }
        return isNews;
      });
    }

    if (!pairs.length) {
      startIndex += requestSize;
      continue;
    }

    const acceptedForBatch = applyPreExtractionFilters(pairs, filterContext, filteredOutRecords);
    if (!acceptedForBatch.length) {
      startIndex += requestSize;
      continue;
    }

    let batchExtractions = [];
    try {
      batchExtractions = await extractBatch(
        acceptedForBatch.map((entry) => ({
          url: entry.formatted.link,
          title: entry.formatted.title,
        })),
        { concurrency, minLength },
      );
    } catch (error) {
      console.error('[GoogleSearch] Batch extraction failed:', error && error.message ? error.message : error);
      batchExtractions = acceptedForBatch.map((entry) => ({
        url: entry.formatted.link,
        extractorMeta: {
          url: entry.formatted.link,
          status: 'failed',
          statusMessage: error && error.message ? error.message : String(error),
        },
      }));
    }

    acceptedForBatch.forEach((pair, index) => {
      pair.extraction = batchExtractions[index];
    });

    allPairs.push(...acceptedForBatch);

    fullBodyCount += batchExtractions.filter(
      (item) => typeof item?.fullText === 'string' && item?.extractorMeta?.status === 'ok',
    ).length;

    if (fullBodyCount >= minFullBodyArticles) {
      break;
    }

    if (!searchResponse.queries?.nextPage || items.length < requestSize) {
      break;
    }

    startIndex += requestSize;
    if (signal && signal.aborted) {
      break;
    }
    await sleep(500, signal);
  }

  if (!allPairs.length) {
    return buildEmptyResponse(filterContext);
  }

  return processExtractedArticles(query, allPairs, {
    filterContext,
    minFullBodyArticles,
    recencyWindowDays: options.recencyWindowDays,
  });
};

module.exports = {
  fetchSearchArticles,
};
