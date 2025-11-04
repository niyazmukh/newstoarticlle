const DEFAULT_MAX_BODY_CHARS = 6000;

const normalizeText = (value) => {
  if (!value) return '';
  const text = String(value);
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[\t ]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
};

const truncateBody = (body, maxChars) => {
  if (!body) return '';
  if (!Number.isFinite(maxChars) || maxChars <= 0) return body;
  if (body.length <= maxChars) return body;
  const sliced = body.slice(0, maxChars);
  const trimmed = sliced.replace(/\s+\S*$/, '').trim();
  return `${trimmed}...`;
};

const cleanArticleSnapshot = (article, opts = {}) => {
  if (!article) return null;
  const maxBodyChars = Number.isFinite(opts.maxBodyChars) ? opts.maxBodyChars : DEFAULT_MAX_BODY_CHARS;

  const titleCandidate =
    article.title ||
    article.name ||
    (article.headline && article.headline.main) ||
    (article.headline && article.headline) ||
    'Untitled article';

  const urlCandidate = article.url || article.link || article.uri || null;

  const bodyCandidate =
    article.body ||
    article.fullText ||
    article.content ||
    article.description ||
    (Array.isArray(article.paragraphs) ? article.paragraphs.join('\n\n') : '') ||
    (article.excerpt || article.summary || '');

  const title = normalizeText(titleCandidate);
  const url = urlCandidate ? String(urlCandidate).trim() : null;
  const bodyNormalized = normalizeText(bodyCandidate);
  const body = truncateBody(bodyNormalized, maxBodyChars);

  return {
    title,
    url,
    body,
  };
};

const cleanArticles = (articles, opts = {}) => {
  if (!Array.isArray(articles)) return [];
  const seen = new Set();
  const cleaned = [];
  for (const raw of articles) {
    const snapshot = cleanArticleSnapshot(raw, opts);
    if (!snapshot) continue;
    const key = snapshot.url || `${snapshot.title}-${snapshot.body.length}`;
    if (key && seen.has(key)) continue;
    if (key) seen.add(key);
    cleaned.push(snapshot);
  }
  return cleaned;
};

module.exports = {
  DEFAULT_MAX_BODY_CHARS,
  cleanArticleSnapshot,
  cleanArticles,
};
