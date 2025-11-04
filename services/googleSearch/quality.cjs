const { STAGE1_FILTER_DEFAULTS } = require('./constants.cjs');

const STOP_WORDS = new Set([
  'and',
  'the',
  'for',
  'with',
  'from',
  'that',
  'this',
  'into',
  'about',
  'your',
  'their',
  'have',
  'will',
  'been',
  'when',
  'where',
  'while',
  'after',
  'before',
  'between',
  'which',
  'shall',
  'should',
  'would',
  'could',
  'here',
  'there',
  'whose',
  'what',
  'who',
  'whom',
  'why',
  'how',
  'but',
  'not',
  'are',
  'was',
  'were',
  'had',
  'has',
  'its',
  'our',
]);

const tokenize = (value, options = {}) => {
  const minLength = Number.isFinite(options.minLength) ? options.minLength : 3;
  if (!value) return [];
  return (String(value).toLowerCase().match(/[a-z0-9]+/g) || []).filter(
    (token) => token.length >= minLength,
  );
};

const createQueryTokens = (query) => {
  const tokens = tokenize(query, { minLength: 3 }).filter((token) => !STOP_WORDS.has(token));
  return new Set(tokens);
};

const countPhraseMatches = (text, phrases) => {
  if (!text || !Array.isArray(phrases)) return 0;
  const lower = text.toLowerCase();
  let count = 0;
  for (const phrase of phrases) {
    if (!phrase) continue;
    if (lower.includes(phrase)) {
      count += 1;
    }
  }
  return count;
};

const computeRelevanceScore = (queryTokens, text) => {
  if (!queryTokens || !queryTokens.size) {
    return 1;
  }
  const tokens = new Set(tokenize(text, { minLength: 3 }));
  if (!tokens.size) {
    return 0;
  }
  let matches = 0;
  for (const token of queryTokens) {
    if (tokens.has(token)) {
      matches += 1;
    }
  }
  return matches / queryTokens.size;
};

const shouldRejectPreExtraction = (candidate, config = STAGE1_FILTER_DEFAULTS, queryTokens = new Set()) => {
  const reasons = [];
  const snippetTokens = tokenize(candidate.snippet || '', { minLength: 2 });
  const snippetWordCount = snippetTokens.length;
  if (!snippetWordCount) {
    reasons.push('missing_snippet');
  } else if (snippetWordCount < config.minSnippetWords) {
    reasons.push('snippet_too_short');
  }

  const titleLower = (candidate.title || '').toLowerCase();
  const snippetLower = (candidate.snippet || '').toLowerCase();
  const urlLower = (candidate.url || '').toLowerCase();

  if (countPhraseMatches(snippetLower, config.snippetBlockPhrases) > 0) {
    reasons.push('snippet_block_phrase');
  }

  if (countPhraseMatches(titleLower, config.promoKeywords) > config.maxPromoMatches) {
    reasons.push('promo_title');
  }

  if (countPhraseMatches(snippetLower, config.promoKeywords) > config.maxPromoMatches) {
    reasons.push('promo_snippet');
  }

  if (Array.isArray(config.bannedUrlIndicators) && config.bannedUrlIndicators.some(
    (fragment) => fragment && urlLower.includes(fragment),
  )) {
    reasons.push('banned_url_segment');
  }

  const relevanceEstimate = computeRelevanceScore(queryTokens, `${candidate.title || ''} ${candidate.snippet || ''}`);
  if (relevanceEstimate < config.minRelevanceScore / 2) {
    reasons.push('low_relevance_snippet');
  }

  return {
    reject: reasons.length > 0,
    reasons,
  };
};

const shouldRejectPostExtraction = (article, config = STAGE1_FILTER_DEFAULTS, queryTokens = new Set()) => {
  const reasons = [];
  const body = article.fullText || article.body || '';
  const bodyTokens = tokenize(body, { minLength: 2 });
  const wordCount = bodyTokens.length;
  const uniqueTokenCount = new Set(bodyTokens).size;

  if (wordCount < config.minBodyWords) {
    reasons.push('body_too_short');
  }

  if (uniqueTokenCount < config.minUniqueBodyWords) {
    reasons.push('body_low_unique_word_count');
  }

  const bodyLower = body.toLowerCase();
  const promoMatches = countPhraseMatches(bodyLower.slice(0, 600), config.promoKeywords);
  if (promoMatches > config.maxPromoMatches) {
    reasons.push('promo_body');
  }

  if (countPhraseMatches(bodyLower, config.bodyBlockPhrases) > config.maxPromoMatches) {
    reasons.push('body_block_phrase');
  }

  const relevanceScore = computeRelevanceScore(
    queryTokens,
    `${article.title || ''} ${article.snippet || ''} ${body}`,
  );

  if (relevanceScore < config.minRelevanceScore) {
    reasons.push('low_relevance');
  }

  return {
    reject: reasons.length > 0,
    reasons,
    wordCount,
    uniqueWordCount: uniqueTokenCount,
    relevanceScore,
    promoMatches,
  };
};

const buildDuplicateSignature = (article) => {
  let urlKey = null;
  if (article.url) {
    try {
      const parsed = new URL(article.url);
      const normalizedPath = parsed.pathname.replace(/\/+$/, '') || '/';
      urlKey = `${parsed.hostname}${normalizedPath}`.toLowerCase();
    } catch (_error) {
      urlKey = String(article.url).toLowerCase();
    }
  }

  const titleTokens = tokenize(article.title || '', { minLength: 3 });
  const titleKey = titleTokens.slice(0, 16).join(' ');

  const body = article.fullText || article.body || '';
  const bodyFingerprint = body
    ? body
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .slice(0, 240)
    : null;

  return {
    urlKey,
    titleKey,
    bodyFingerprint,
  };
};

const createReasonBucket = () => ({
  total: 0,
  byReason: Object.create(null),
});

const recordReasons = (bucket, reasons) => {
  if (!bucket) return;
  bucket.total += 1;
  if (!Array.isArray(reasons)) {
    return;
  }
  for (const reason of reasons) {
    const key = reason || 'unknown';
    bucket.byReason[key] = (bucket.byReason[key] || 0) + 1;
  }
};

const buildFilterConfig = (overrides) => {
  const base = {
    ...STAGE1_FILTER_DEFAULTS,
  };

  if (Array.isArray(base.promoKeywords)) base.promoKeywords = [...base.promoKeywords];
  if (Array.isArray(base.snippetBlockPhrases)) base.snippetBlockPhrases = [...base.snippetBlockPhrases];
  if (Array.isArray(base.bodyBlockPhrases)) base.bodyBlockPhrases = [...base.bodyBlockPhrases];
  if (Array.isArray(base.bannedUrlIndicators)) base.bannedUrlIndicators = [...base.bannedUrlIndicators];

  if (overrides && typeof overrides === 'object') {
    for (const [key, value] of Object.entries(overrides)) {
      if (value == null || value === '') continue;
      if (Array.isArray(base[key]) && Array.isArray(value)) {
        base[key] = value.map((item) => String(item).trim().toLowerCase()).filter(Boolean);
        continue;
      }
      base[key] = value;
    }
  }

  return base;
};

const buildFilterContext = (query, overrides) => ({
  config: buildFilterConfig(overrides),
  queryTokens: createQueryTokens(query),
  duplicateState: {
    urlKeys: new Set(),
    titleKeys: new Set(),
    bodyFingerprints: new Set(),
  },
  metrics: {
    pre: createReasonBucket(),
    post: createReasonBucket(),
    duplicates: createReasonBucket(),
  },
  quality: {
    accepted: 0,
    totalRelevance: 0,
    minRelevance: null,
    maxRelevance: null,
  },
});

const updateQualityStats = (qualityStats, relevanceScore) => {
  if (!qualityStats) return;
  qualityStats.accepted += 1;
  qualityStats.totalRelevance += relevanceScore;
  qualityStats.minRelevance =
    qualityStats.minRelevance == null ? relevanceScore : Math.min(qualityStats.minRelevance, relevanceScore);
  qualityStats.maxRelevance =
    qualityStats.maxRelevance == null ? relevanceScore : Math.max(qualityStats.maxRelevance, relevanceScore);
};

module.exports = {
  tokenize,
  createQueryTokens,
  computeRelevanceScore,
  shouldRejectPreExtraction,
  shouldRejectPostExtraction,
  buildDuplicateSignature,
  createReasonBucket,
  recordReasons,
  buildFilterConfig,
  buildFilterContext,
  updateQualityStats,
};
