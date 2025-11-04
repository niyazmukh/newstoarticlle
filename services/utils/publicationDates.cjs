const HOURS_IN_MS = 60 * 60 * 1000;

const RELATIVE_TIME_FACTORS = new Map([
  ['hour', HOURS_IN_MS],
  ['day', 24 * HOURS_IN_MS],
  ['week', 7 * 24 * HOURS_IN_MS],
  ['month', 30 * 24 * HOURS_IN_MS],
  ['year', 365 * 24 * HOURS_IN_MS],
]);

const PUBLICATION_META_WEIGHTS = new Map([
  ['article:published_time', 100],
  ['article:published', 95],
  ['og:published_time', 90],
  ['datepublished', 85],
  ['dc.date.issued', 82],
  ['dc.date', 80],
  ['dc.date.published', 80],
  ['citation_publication_date', 78],
  ['parsely-pub-date', 75],
  ['sailthru.date', 75],
  ['publishdate', 70],
  ['pubdate', 68],
  ['article:modified_time', 65],
  ['datemodified', 62],
  ['og:updated_time', 60],
  ['uploaddate', 60],
  ['date', 55],
  ['lastmod', 45],
  ['modified', 45],
  ['updated', 42],
]);

const parseRelativeDate = (value) => {
  if (!value) return null;
  const match = String(value)
    .trim()
    .toLowerCase()
    .match(/^(about\s+)?(\d{1,3})\s+(hour|day|week|month|year)s?\s+ago$/);
  if (!match) return null;
  const count = Number.parseInt(match[2], 10);
  const unit = match[3];
  const factor = RELATIVE_TIME_FACTORS.get(unit);
  if (!Number.isFinite(count) || !factor) return null;
  const timestamp = Date.now() - count * factor;
  if (!Number.isFinite(timestamp)) return null;
  return new Date(timestamp);
};

const parseDateValue = (rawValue) => {
  if (rawValue == null) return null;
  if (rawValue instanceof Date) {
    return Number.isFinite(rawValue.getTime()) ? rawValue : null;
  }

  const relative = parseRelativeDate(rawValue);
  if (relative) return relative;

  const text = String(rawValue).trim();
  if (!text) return null;

  if (/^\d{10,13}$/.test(text)) {
    const numeric = text.length === 13 ? Number(text) : Number(text) * 1000;
    if (Number.isFinite(numeric)) {
      const numericDate = new Date(numeric);
      if (Number.isFinite(numericDate.getTime())) return numericDate;
    }
  }

  const normalized = text.replace(/\s+/g, ' ').replace(/\.(?=\s|$)/g, '.');
  const parsed = Date.parse(normalized);
  if (Number.isNaN(parsed)) return null;
  const date = new Date(parsed);
  return Number.isFinite(date.getTime()) ? date : null;
};

const buildCandidate = ({ date, raw, source, weight, provenance }) => {
  if (!date) return null;
  const safeWeight = Number.isFinite(weight) ? weight : 50;
  return {
    date,
    iso: date.toISOString(),
    raw: typeof raw === 'string' ? raw.trim() : raw,
    source: source || null,
    weight: safeWeight,
    provenance: provenance || null,
  };
};

const pickBestCandidate = (candidates) => {
  if (!Array.isArray(candidates) || !candidates.length) return null;
  const sorted = candidates.slice().sort((a, b) => {
    if (b.weight !== a.weight) return b.weight - a.weight;
    return b.date.getTime() - a.date.getTime();
  });
  return sorted[0];
};

const collectMetaTagCandidates = (document) => {
  const candidates = [];
  const metaNodes = Array.from(document.querySelectorAll('meta'));
  for (const node of metaNodes) {
    const property = node.getAttribute('property');
    const name = node.getAttribute('name');
    const itemprop = node.getAttribute('itemprop');
    const key = property || name || itemprop;
    if (!key) continue;
    const lowerKey = key.toLowerCase();
    const content = node.getAttribute('content');
    if (!content) continue;
    const baseWeight = PUBLICATION_META_WEIGHTS.get(lowerKey) || (lowerKey.includes('publish') ? 70 : lowerKey.includes('modified') ? 45 : lowerKey.includes('update') ? 40 : lowerKey.includes('date') ? 35 : 0);
    if (!baseWeight) continue;
    const candidate = buildCandidate({ date: parseDateValue(content), raw: content, source: `meta:${key}`, weight: baseWeight });
    if (candidate) candidates.push(candidate);
  }
  return candidates;
};

const collectTimeTagCandidates = (document) => {
  const candidates = [];
  const timeNodes = Array.from(document.querySelectorAll('time'));
  for (const node of timeNodes) {
    const datetime = node.getAttribute('datetime');
    const weight = node.hasAttribute('pubdate') ? 65 : 40;
    if (datetime) {
      const candidate = buildCandidate({ date: parseDateValue(datetime), raw: datetime, source: 'time:datetime', weight });
      if (candidate) {
        candidates.push(candidate);
        continue;
      }
    }
    const text = node.textContent;
    if (text) {
      const candidate = buildCandidate({ date: parseDateValue(text), raw: text, source: 'time:text', weight: weight - 5 });
      if (candidate) candidates.push(candidate);
    }
  }
  return candidates;
};

const collectJsonLdCandidates = (document) => {
  const candidates = [];
  const scripts = Array.from(document.querySelectorAll('script[type="application/ld+json"]'));
  for (const script of scripts) {
    const rawJson = script.textContent || script.innerHTML;
    if (!rawJson) continue;
    try {
      const data = JSON.parse(rawJson);
      const stack = Array.isArray(data) ? [...data] : [data];
      let iterations = 0;
      while (stack.length && iterations < 200) {
        iterations += 1;
        const node = stack.pop();
        if (!node || typeof node !== 'object') continue;
        for (const [key, value] of Object.entries(node)) {
          const lowerKey = key.toLowerCase();
          if (['datepublished', 'datemodified', 'datecreated', 'uploaddate'].includes(lowerKey)) {
            const baseWeight = lowerKey === 'datepublished' ? 90 : lowerKey === 'datecreated' ? 70 : 60;
            const candidate = buildCandidate({ date: parseDateValue(value), raw: value, source: `ld+json:${key}`, weight: baseWeight });
            if (candidate) candidates.push(candidate);
          }
          if (value && typeof value === 'object') {
            stack.push(value);
          }
        }
      }
    } catch (e) {
      // ignore malformed JSON
    }
  }
  return candidates;
};

const extractPublicationMetadataFromDocument = (document) => {
  if (!document) {
    return {
      publishedAt: null,
      modifiedAt: null,
      candidateCount: 0,
    };
  }

  const candidates = [
    ...collectMetaTagCandidates(document),
    ...collectJsonLdCandidates(document),
    ...collectTimeTagCandidates(document),
  ];

  if (!candidates.length) {
    return {
      publishedAt: null,
      modifiedAt: null,
      candidateCount: 0,
    };
  }

  const publishedCandidate = pickBestCandidate(
    candidates.filter((candidate) => candidate.source && !candidate.source.toLowerCase().includes('mod'))
  ) || pickBestCandidate(candidates);

  const modifiedCandidate = pickBestCandidate(
    candidates.filter((candidate) => candidate.source && candidate.source.toLowerCase().includes('mod'))
  );

  return {
    publishedAt: publishedCandidate ? publishedCandidate.date : null,
    publishedAtRaw: publishedCandidate ? publishedCandidate.raw : null,
    publishedAtSource: publishedCandidate ? publishedCandidate.source : null,
    modifiedAt: modifiedCandidate ? modifiedCandidate.date : null,
    modifiedAtRaw: modifiedCandidate ? modifiedCandidate.raw : null,
    modifiedAtSource: modifiedCandidate ? modifiedCandidate.source : null,
    candidateCount: candidates.length,
  };
};

module.exports = {
  HOURS_IN_MS,
  RELATIVE_TIME_FACTORS,
  PUBLICATION_META_WEIGHTS,
  parseRelativeDate,
  parseDateValue,
  buildCandidate,
  pickBestCandidate,
  collectMetaTagCandidates,
  collectTimeTagCandidates,
  collectJsonLdCandidates,
  extractPublicationMetadataFromDocument,
};
