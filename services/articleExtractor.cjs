const { JSDOM } = require('jsdom');
const { Readability } = require('@mozilla/readability');
const { saveJsonToFile, sanitizeFileName } = require('../server/utils/fileStorage.cjs');
const {
  extractPublicationMetadataFromDocument,
} = require('./utils/publicationDates.cjs');

// Lightweight robots.txt check for User-agent: *
const checkRobotsAllow = async (url, userAgent = '*') => {
  try {
    const u = new URL(url);
    const robotsUrl = `${u.protocol}//${u.host}/robots.txt`;
    const res = await fetch(robotsUrl, { method: 'GET' });
    if (!res.ok) return true; // assume allowed if robots.txt unreachable
    const txt = await res.text();
    // Parse simple Disallow lines for User-agent: *
    const lines = txt.split(/\r?\n/).map(l => l.trim());
    let applies = false;
    let disallows = [];
    for (const l of lines) {
      if (!l) continue;
      const low = l.toLowerCase();
      if (low.startsWith('user-agent:')) {
        const agent = l.split(':')[1].trim();
        applies = (agent === '*' || agent === userAgent);
      }
      if (applies && low.startsWith('disallow:')) {
        const rule = l.split(':').slice(1).join(':').trim();
        if (rule) disallows.push(rule);
      }
    }
    const pathPart = new URL(url).pathname || '/';
    for (const rule of disallows) {
      if (pathPart.startsWith(rule)) return false;
    }
    return true;
  } catch (e) {
    return true; // be permissive on parse errors
  }
};

// Simple retry helper
const retry = async (fn, attempts = 3, initialDelay = 500) => {
  let attempt = 0;
  while (attempt < attempts) {
    try {
      return await fn();
    } catch (err) {
      attempt++;
      if (attempt >= attempts) throw err;
      const wait = initialDelay * Math.pow(2, attempt - 1);
      await new Promise(r => setTimeout(r, wait));
    }
  }
};

// Concurrency runner
const runWithConcurrency = async (items, handler, concurrency = 3) => {
  const results = [];
  let idx = 0;
  const workers = new Array(concurrency).fill(null).map(async () => {
    while (true) {
      const i = idx++;
      if (i >= items.length) break;
      try {
        results[i] = await handler(items[i]);
      } catch (e) {
        results[i] = { error: e && e.message ? e.message : String(e) };
      }
    }
  });
  await Promise.all(workers);
  return results;
};

const extractArticle = async (article, opts = {}) => {
  const url = typeof article === 'string' ? article : article.url;
  const meta = { url, status: 'pending', statusMessage: null, fetchTimeMs: 0, attempts: 0 };

  // Respect robots.txt
  const allowed = await checkRobotsAllow(url);
  if (!allowed) {
    meta.status = 'skipped';
    meta.statusMessage = 'disallowed by robots.txt';
    return { url, extractorMeta: meta };
  }

  try {
    const start = Date.now();
    const res = await retry(() => fetch(url, { redirect: 'follow', headers: { 'User-Agent': 'gemini-content-pipeline/1.0 (+https://example.com)' } }), opts.retries || 2, opts.backoff || 500);
    meta.attempts += 1;
    meta.fetchTimeMs = Date.now() - start;
    if (!res.ok) {
      meta.status = 'failed';
      meta.statusMessage = `http ${res.status}`;
      return { url, extractorMeta: meta };
    }

    const cType = res.headers.get('content-type') || '';
    if (!cType.includes('text/html')) {
      meta.status = 'skipped';
      meta.statusMessage = `non-html content-type: ${cType}`;
      return { url, extractorMeta: meta };
    }

    const html = await res.text();
    const dom = new JSDOM(html, { url });
    const { document } = dom.window;
    const reader = new Readability(document);
    const parsed = reader.parse();
    if (!parsed || !parsed.textContent || parsed.textContent.trim().length < (opts.minLength || 200)) {
      // Heuristic: look for paywall markers
      const bodyText = dom.window.document.body ? dom.window.document.body.textContent : '';
      const paywallIndicators = ['paywall', 'subscription', 'log in', 'sign in', 'cookie', 'subscription_required'];
      const lower = (bodyText || '').toLowerCase();
      const isPaywalled = paywallIndicators.some(k => lower.includes(k));
      if (isPaywalled) {
        meta.status = 'paywall';
        meta.statusMessage = 'paywall detected or extracted content too short';
        return { url, extractorMeta: meta };
      }
      meta.status = 'failed';
      meta.statusMessage = 'extraction returned insufficient content';
      // Save raw HTML for debugging
      saveJsonToFile('articles', `raw_html_${Date.now()}_${encodeURIComponent(url).slice(0,80)}.html`, { url, htmlSnippet: html.slice(0, 2000) });
      return { url, extractorMeta: meta };
    }

    meta.status = 'ok';
    meta.statusMessage = 'extracted';
    const publicationMeta = extractPublicationMetadataFromDocument(document);

    const result = {
      url,
      title: parsed.title || article.title || null,
      fullText: parsed.textContent || '',
      contentHtml: parsed.content || '',
      extractorMeta: meta,
      publicationMetadata: {
        publishedAt: publicationMeta.publishedAt ? publicationMeta.publishedAt.toISOString() : null,
        publishedAtSource: publicationMeta.publishedAtSource || null,
        publishedAtRaw: publicationMeta.publishedAtRaw || null,
        modifiedAt: publicationMeta.modifiedAt ? publicationMeta.modifiedAt.toISOString() : null,
        modifiedAtSource: publicationMeta.modifiedAtSource || null,
        modifiedAtRaw: publicationMeta.modifiedAtRaw || null,
        candidateCount: publicationMeta.candidateCount,
      },
    };

    // Save to disk for auditability
    try {
      const id = sanitizeFileName(`${(article && article.title) || parsed.title || url}`) + '_' + Date.now();
      saveJsonToFile('articles', `${id}.json`, {
        meta: result.extractorMeta,
        url: result.url,
        title: result.title,
        fullText: result.fullText,
        publicationMetadata: result.publicationMetadata,
      });
    } catch (e) {
      // non-fatal
    }

    return result;
  } catch (error) {
    meta.status = 'failed';
    meta.statusMessage = error && error.message ? error.message : String(error);
    return { url, extractorMeta: meta };
  }
};

const extractBatch = async (articles, opts = {}) => {
  const concurrency = opts.concurrency || 3;
  // articles can be array of article objects or urls
  const handler = async (article) => await extractArticle(article, opts);
  const results = await runWithConcurrency(articles, handler, concurrency);
  return results;
};

module.exports = { extractArticle, extractBatch };
