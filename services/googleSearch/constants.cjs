const { HOURS_IN_MS } = require('../utils/publicationDates.cjs');

const GOOGLE_SEARCH_API_URL = 'https://www.googleapis.com/customsearch/v1';

const API_LIMITS = Object.freeze({
  MAX_TOTAL_RESULTS: 100,
  MAX_RESULTS_PER_PAGE: 10,
});

const RETRY_CONFIG = Object.freeze({
  MAX_ATTEMPTS: 3,
  INITIAL_DELAY_MS: 1000,
});

const DAYS_IN_MS = 24 * HOURS_IN_MS;

const DEFAULT_GOOGLE_RECENCY_DAYS = (() => {
  const raw = Number.parseFloat(process.env.GOOGLE_SEARCH_RECENCY_DAYS);
  return Number.isFinite(raw) && raw > 0 ? raw : 7;
})();

const parsePositiveInteger = (raw, fallback) => {
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const parsePositiveFloat = (raw, fallback) => {
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed)) return fallback;
  if (parsed < 0) return fallback;
  return parsed;
};

const parseList = (raw, fallback) => {
  if (!raw) {
    return Object.freeze([...fallback]);
  }
  const list = String(raw)
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  return Object.freeze(list.length ? list : [...fallback]);
};

const DEFAULT_PROMO_KEYWORDS = Object.freeze([
  'request a demo',
  'book a demo',
  'contact sales',
  'contact us',
  'pricing',
  'plans',
  'sign up',
  'get in touch',
  'subscribe',
  'join now',
  'buy now',
  'limited time',
  'free trial',
]);

const DEFAULT_SNIPPET_BLOCK_PHRASES = Object.freeze([
  'contact us',
  'careers',
  'job openings',
  'address',
  'phone number',
  'customer support',
  'privacy policy',
  'terms of service',
]);

const DEFAULT_BODY_BLOCK_PHRASES = Object.freeze([
  'cookie policy',
  'privacy policy',
  'all rights reserved',
  'contact our sales team',
  'schedule a demo',
  'visit our showroom',
  'call us today',
  'for pricing information',
  'sign up for our newsletter',
]);

const DEFAULT_BANNED_URL_INDICATORS = Object.freeze([
  '/contact',
  '/contact-us',
  '/about',
  '/about-us',
  '/pricing',
  '/plans',
  '/demo',
  '/request-demo',
  '/book-demo',
  '/signup',
  '/sign-up',
  '/login',
  '/register',
  '/careers',
  '/jobs',
  '/support',
  '/help',
  '/privacy',
  '/terms',
  '/legal',
]);

const STAGE1_FILTER_DEFAULTS = Object.freeze({
  minSnippetWords: parsePositiveInteger(process.env.GOOGLE_STAGE1_MIN_SNIPPET_WORDS, 12),
  minBodyWords: parsePositiveInteger(process.env.GOOGLE_STAGE1_MIN_BODY_WORDS, 140),
  minUniqueBodyWords: parsePositiveInteger(process.env.GOOGLE_STAGE1_MIN_UNIQUE_WORDS, 80),
  minRelevanceScore: parsePositiveFloat(process.env.GOOGLE_STAGE1_MIN_RELEVANCE, 0.25),
  promoKeywords: parseList(process.env.GOOGLE_STAGE1_PROMO_KEYWORDS, DEFAULT_PROMO_KEYWORDS),
  snippetBlockPhrases: parseList(process.env.GOOGLE_STAGE1_SNIPPET_BLOCK_PHRASES, DEFAULT_SNIPPET_BLOCK_PHRASES),
  bodyBlockPhrases: parseList(process.env.GOOGLE_STAGE1_BODY_BLOCK_PHRASES, DEFAULT_BODY_BLOCK_PHRASES),
  bannedUrlIndicators: parseList(process.env.GOOGLE_STAGE1_BANNED_URL_INDICATORS, DEFAULT_BANNED_URL_INDICATORS),
  maxPromoMatches: parsePositiveInteger(process.env.GOOGLE_STAGE1_MAX_PROMO_MATCHES, 2),
});

module.exports = {
  GOOGLE_SEARCH_API_URL,
  API_LIMITS,
  RETRY_CONFIG,
  DAYS_IN_MS,
  DEFAULT_GOOGLE_RECENCY_DAYS,
  HOURS_IN_MS,
  STAGE1_FILTER_DEFAULTS,
};
