import dns from 'node:dns/promises';
import net from 'node:net';
import { URL } from 'node:url';
import crypto from 'node:crypto';
import { JSDOM, VirtualConsole } from 'jsdom';
import { Readability } from '@mozilla/readability';
import type { AppConfig } from '../config/config';
import type { ConnectorArticle, NormalizedArticle, ProviderName } from './types';
import { buildExcerpt } from '../utils/text';

export interface ExtractionOptions {
  config: AppConfig;
  queryTokens: string[];
  signal?: AbortSignal;
}

export interface ExtractionOutcome {
  article: NormalizedArticle | null;
  error?: string;
  meta: {
    fetchMs: number;
    parseMs: number;
    redirectedUrl?: string;
    cacheHit?: boolean;
  };
}

const TRUSTED_PROTOCOLS = new Set(['http:', 'https:']);

const PRIVATE_IP_RANGES = [
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2[0-9]|3[0-1])\./,
];

const PRIVATE_IPV6_PREFIXES = ['fc', 'fd', 'fe80', '::1'];

const isPrivateIp = (ip: string): boolean => {
  if (net.isIP(ip) === 6) {
    const normalized = ip.toLowerCase();
    return PRIVATE_IPV6_PREFIXES.some((prefix) => normalized.startsWith(prefix));
  }
  return PRIVATE_IP_RANGES.some((pattern) => pattern.test(ip));
};

const assertUrlAllowed = async (rawUrl: string) => {
  const parsed = new URL(rawUrl);
  if (!TRUSTED_PROTOCOLS.has(parsed.protocol)) {
    throw new Error(`Unsupported protocol: ${parsed.protocol}`);
  }

  if (parsed.hostname === 'localhost' || parsed.hostname.endsWith('.local')) {
    throw new Error(`Blocked hostname: ${parsed.hostname}`);
  }

  if (net.isIP(parsed.hostname) && isPrivateIp(parsed.hostname)) {
    throw new Error(`Blocked IP address: ${parsed.hostname}`);
  }

  try {
    const lookups = await dns.lookup(parsed.hostname, { all: true });
    if (lookups.some((entry) => isPrivateIp(entry.address))) {
      throw new Error(`Hostname resolves to a private address: ${parsed.hostname}`);
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOTFOUND') {
      return;
    }
    throw error;
  }
};

const fetchWithTimeout = async (url: string, options: { timeoutMs: number; userAgent: string; signal?: AbortSignal }) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs);
  let abortListener: (() => void) | null = null;

  if (options.signal) {
    if (options.signal.aborted) {
      clearTimeout(timer);
      throw new Error('Aborted');
    }
    abortListener = () => controller.abort();
    options.signal.addEventListener('abort', abortListener, { once: true });
  }

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'User-Agent': options.userAgent,
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      redirect: 'follow',
      signal: controller.signal,
    });
    return response;
  } finally {
    clearTimeout(timer);
    if (abortListener && options.signal) {
      options.signal.removeEventListener('abort', abortListener);
    }
  }
};

const canonicalizeUrl = (rawUrl: string): string => {
  const url = new URL(rawUrl);
  const params = Array.from(url.searchParams.entries()).filter(([key]) => !key.toLowerCase().startsWith('utm_'));
  url.search = '';
  for (const [key, value] of params) {
    url.searchParams.append(key, value);
  }
  url.hash = '';
  return url.toString();
};

const metaDateKeys = [
  'article:published_time',
  'article:modified_time',
  'og:published_time',
  'og:updated_time',
  'datepublished',
  'datemodified',
  'dc.date',
  'dc.date.issued',
  'dc.date.published',
  'citation_publication_date',
  'parsely-pub-date',
  'sailthru.date',
  'publishdate',
  'pubdate',
  'updated',
  'lastmod',
];

const parseDateValue = (value: string | null | undefined): Date | null => {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^\d{10,13}$/.test(trimmed)) {
    const epoch = trimmed.length === 13 ? Number(trimmed) : Number(trimmed) * 1000;
    if (Number.isFinite(epoch)) {
      const date = new Date(epoch);
      return Number.isNaN(date.getTime()) ? null : date;
    }
  }
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) {
    return null;
  }
  const date = new Date(parsed);
  return Number.isNaN(date.getTime()) ? null : date;
};

const extractDates = (document: Document) => {
  const candidates: { date: Date; source: string }[] = [];

  const metaTags = Array.from(document.querySelectorAll('meta'));
  for (const meta of metaTags) {
    const key = meta.getAttribute('property') || meta.getAttribute('name') || meta.getAttribute('itemprop');
    if (!key) continue;
    if (!metaDateKeys.includes(key.toLowerCase())) continue;
    const content = meta.getAttribute('content');
    const date = parseDateValue(content);
    if (date) {
      candidates.push({ date, source: `meta:${key}` });
    }
  }

  const timeTags = Array.from(document.querySelectorAll('time'));
  for (const node of timeTags) {
    const datetime = node.getAttribute('datetime') || node.getAttribute('content') || node.textContent;
    const date = parseDateValue(datetime || undefined);
    if (date) {
      candidates.push({ date, source: 'time' });
    }
  }

  if (!candidates.length) {
    return { published: null, modified: null };
  }

  candidates.sort((a, b) => b.date.getTime() - a.date.getTime());
  const latest = candidates[0];
  const earliest = candidates[candidates.length - 1];

  return {
    published: earliest.date,
    modified: latest.date,
  };
};

const tokenize = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

const computeRelevance = (tokens: string[], queryTokens: string[]): number => {
  if (!tokens.length || !queryTokens.length) {
    return 0;
  }
  const set = new Set(tokens);
  const hits = queryTokens.reduce((count, token) => (set.has(token) ? count + 1 : count), 0);
  return Number((hits / queryTokens.length).toFixed(3));
};

interface CachedOutcome {
  outcome: ExtractionOutcome;
  expiresAt: number;
}

const extractionCache = new Map<string, CachedOutcome>();
let cacheSweepCounter = 0;

const normalizeCacheKey = (url: string): string => {
  try {
    const parsed = new URL(url);
    parsed.hash = '';
    parsed.search = '';
    return parsed.toString().toLowerCase();
  } catch {
    return url.trim().toLowerCase();
  }
};

const cloneArticle = (article: NormalizedArticle): NormalizedArticle => ({
  ...article,
  quality: { ...article.quality },
  provenance: { ...article.provenance },
});

const cloneOutcome = (outcome: ExtractionOutcome, cacheHit: boolean): ExtractionOutcome => ({
  article: outcome.article ? cloneArticle(outcome.article) : null,
  error: outcome.error,
  meta: {
    ...outcome.meta,
    cacheHit,
  },
});

const getCachedOutcome = (key: string, now: number): ExtractionOutcome | null => {
  const entry = extractionCache.get(key);
  if (!entry) {
    return null;
  }
  if (entry.expiresAt <= now) {
    extractionCache.delete(key);
    return null;
  }
  return cloneOutcome(entry.outcome, true);
};

const storeOutcome = (keys: string[], outcome: ExtractionOutcome, ttlMs: number, now: number) => {
  if (ttlMs <= 0 || !outcome.article) {
    return;
  }
  const expiresAt = now + ttlMs;
  const stored = cloneOutcome(outcome, false);
  for (const key of keys) {
    if (!key) {
      continue;
    }
    extractionCache.set(key, { outcome: stored, expiresAt });
  }
};

const sweepExpiredCacheEntries = (now: number) => {
  cacheSweepCounter += 1;
  if (cacheSweepCounter % 50 !== 0) {
    return;
  }
  for (const [key, entry] of extractionCache) {
    if (entry.expiresAt <= now) {
      extractionCache.delete(key);
    }
  }
};

export const extractArticle = async (
  input: ConnectorArticle,
  provider: ProviderName,
  options: ExtractionOptions,
): Promise<ExtractionOutcome> => {
  const started = Date.now();
  const cacheTtlMs = options.config.retrieval.cacheTtlMs ?? 0;
  const cacheKey = normalizeCacheKey(input.url);
  sweepExpiredCacheEntries(started);
  if (cacheTtlMs > 0) {
    const cached = getCachedOutcome(cacheKey, started);
    if (cached) {
      return cached;
    }
  }
  try {
    await assertUrlAllowed(input.url);
  } catch (error) {
    return {
      article: null,
      error: (error as Error).message,
      meta: { fetchMs: 0, parseMs: 0 },
    };
  }

  const fetchStart = Date.now();
  try {
    const response = await fetchWithTimeout(input.url, {
      timeoutMs: options.config.retrieval.fetchTimeoutMs,
      userAgent: options.config.retrieval.userAgent,
      signal: options.signal,
    });

    if (!response.ok) {
      // If blocked or non-success, attempt provider fallback where available (e.g., EventRegistry body)
      if (provider === 'eventregistry' && input.providerData) {
        const bodyText =
          (input.providerData as any).body ||
          (input.providerData as any).articleBody ||
          (input.providerData as any).content ||
          null;
        if (typeof bodyText === 'string' && bodyText.trim().length > 200) {
          const canonicalUrl = canonicalizeUrl(input.url);
          let host: string;
          try {
            host = new URL(canonicalUrl).hostname;
          } catch {
            host = canonicalUrl;
          }
          const textContent = String(bodyText).trim();
          const wordTokens = tokenize(textContent);
          const uniqueWordCount = new Set(wordTokens).size;
          const wordCount = wordTokens.length;
          const excerpt = buildExcerpt(textContent);
          const id = crypto.createHash('sha1').update(canonicalUrl).digest('hex');

          const article: NormalizedArticle = {
            id,
            title: input.title || canonicalUrl,
            canonicalUrl,
            sourceHost: host,
            sourceName: input.sourceName ?? host,
            sourceLabel: input.sourceName ?? null,
            publishedAt: input.publishedAt ?? null,
            modifiedAt: null,
            excerpt,
            body: textContent,
            hasExtractedBody: true,
            quality: {
              wordCount,
              uniqueWordCount,
              relevanceScore: computeRelevance(wordTokens, options.queryTokens),
            },
            provenance: {
              provider,
              providerId: input.id,
              rawRef: undefined,
            },
          };
          return {
            article,
            meta: { fetchMs: Date.now() - fetchStart, parseMs: 0 },
          };
        }
      }
      return {
        article: null,
        error: `HTTP ${response.status}`,
        meta: { fetchMs: Date.now() - fetchStart, parseMs: 0 },
      };
    }

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('text/html')) {
      // Non-HTML. Attempt provider fallback where possible (EventRegistry body)
      if (provider === 'eventregistry' && input.providerData) {
        const bodyText =
          (input.providerData as any).body ||
          (input.providerData as any).articleBody ||
          (input.providerData as any).content ||
          null;
        if (typeof bodyText === 'string' && bodyText.trim().length > 200) {
          const canonicalUrl = canonicalizeUrl(input.url);
          let host: string;
          try {
            host = new URL(canonicalUrl).hostname;
          } catch {
            host = canonicalUrl;
          }
          const textContent = String(bodyText).trim();
          const wordTokens = tokenize(textContent);
          const uniqueWordCount = new Set(wordTokens).size;
          const wordCount = wordTokens.length;
          const excerpt = buildExcerpt(textContent);
          const id = crypto.createHash('sha1').update(canonicalUrl).digest('hex');

          const article: NormalizedArticle = {
            id,
            title: input.title || canonicalUrl,
            canonicalUrl,
            sourceHost: host,
            sourceName: input.sourceName ?? host,
            sourceLabel: input.sourceName ?? null,
            publishedAt: input.publishedAt ?? null,
            modifiedAt: null,
            excerpt,
            body: textContent,
            hasExtractedBody: true,
            quality: {
              wordCount,
              uniqueWordCount,
              relevanceScore: computeRelevance(wordTokens, options.queryTokens),
            },
            provenance: {
              provider,
              providerId: input.id,
              rawRef: undefined,
            },
          };
          return {
            article,
            meta: { fetchMs: Date.now() - fetchStart, parseMs: 0 },
          };
        }
      }
      return {
        article: null,
        error: `Unsupported content-type: ${contentType}`,
        meta: { fetchMs: Date.now() - fetchStart, parseMs: 0 },
      };
    }

    const html = await response.text();
    const fetchMs = Date.now() - fetchStart;

    const parseStart = Date.now();
    const virtualConsole = new VirtualConsole();
    // Suppress noisy jsdom CSS parsing errors and related warnings.
    virtualConsole.on('error', () => {});
    virtualConsole.on('warn', () => {});
    virtualConsole.on('jsdomError', () => {});

    const dom = new JSDOM(html, { url: response.url || input.url, virtualConsole });
    const reader = new Readability(dom.window.document, {
      debug: false,
    });
    const parsed = reader.parse();
    const parseMs = Date.now() - parseStart;

    const canonicalLink =
      dom.window.document.querySelector('link[rel="canonical"]')?.getAttribute('href') ||
      response.url ||
      input.url;

    const canonicalUrl = canonicalizeUrl(canonicalLink);
    const id = crypto.createHash('sha1').update(canonicalUrl).digest('hex');
    const sourceUrl = new URL(canonicalUrl);
    const title = parsed?.title?.trim() || input.title || sourceUrl.href;
    let textContent = parsed?.textContent?.trim() || '';
    const content = parsed?.content || '';
    // If Readability failed to extract meaningful text, attempt provider fallbacks
    if (textContent.length < 200 && input.providerData) {
      if (provider === 'eventregistry') {
        const fallback =
          (input.providerData as any).body ||
          (input.providerData as any).articleBody ||
          (input.providerData as any).content ||
          null;
        if (typeof fallback === 'string' && fallback.trim().length >= 200) {
          textContent = String(fallback).trim();
        }
      } else if (provider === 'newsapi') {
        const fallback = (input.providerData as any).content || (input.providerData as any).description || null;
        if (typeof fallback === 'string' && fallback.trim().length >= 200) {
          textContent = String(fallback).trim();
        }
      }
    }

    const wordTokens = tokenize(textContent);
    const uniqueWordCount = new Set(wordTokens).size;
    const wordCount = wordTokens.length;
    const excerpt = buildExcerpt(textContent);

    const dates = extractDates(dom.window.document);
    const publishedAt = dates.published?.toISOString() ?? input.publishedAt ?? null;
    const modifiedAt = dates.modified?.toISOString() ?? null;

    const providerSourceName =
      input.providerData && typeof input.providerData === 'object' && 'source' in input.providerData
        ? ((input.providerData as any).source?.name ??
            (input.providerData as any).source?.title ??
            null)
        : null;

    const article: NormalizedArticle = {
      id,
      title,
      canonicalUrl,
      sourceHost: sourceUrl.hostname,
      sourceName: input.sourceName ?? providerSourceName ?? sourceUrl.hostname,
      sourceLabel: input.sourceName ?? null,
      publishedAt,
      modifiedAt,
      excerpt,
      body: textContent,
      hasExtractedBody: textContent.length > 0,
      quality: {
        wordCount,
        uniqueWordCount,
        relevanceScore: computeRelevance(wordTokens, options.queryTokens),
      },
      provenance: {
        provider,
        providerId: input.id,
        rawRef: undefined,
      },
    };

    const redirectedUrl = response.url && response.url !== input.url ? response.url : undefined;
    const outcome: ExtractionOutcome = {
      article,
      meta: {
        fetchMs,
        parseMs,
        redirectedUrl,
        cacheHit: false,
      },
    };

    if (cacheTtlMs > 0) {
      const keys = new Set<string>();
      if (cacheKey) {
        keys.add(cacheKey);
      }
      const canonicalKey = normalizeCacheKey(canonicalUrl);
      if (canonicalKey) {
        keys.add(canonicalKey);
      }
      if (redirectedUrl) {
        const redirectedKey = normalizeCacheKey(redirectedUrl);
        if (redirectedKey) {
          keys.add(redirectedKey);
        }
      }
      const storeTimestamp = Date.now();
      storeOutcome(Array.from(keys), outcome, cacheTtlMs, storeTimestamp);
    }

    return outcome;
  } catch (error) {
    return {
      article: null,
      error: error instanceof Error ? error.message : String(error),
      meta: { fetchMs: Date.now() - fetchStart, parseMs: 0 },
    };
  }
};
