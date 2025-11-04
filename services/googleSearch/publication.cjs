const {
  PUBLICATION_META_WEIGHTS,
  parseDateValue,
  buildCandidate,
  pickBestCandidate,
} = require('../utils/publicationDates.cjs');

const PUBLICATION_WEIGHTS = PUBLICATION_META_WEIGHTS;

const extractPagemapCandidates = (rawItem) => {
  const pagemap = rawItem && rawItem.pagemap;
  if (!pagemap) return [];

  const candidates = [];
  const metaEntries = Array.isArray(pagemap.metatags) ? pagemap.metatags : [];

  for (const entry of metaEntries) {
    if (!entry || typeof entry !== 'object') continue;

    for (const [key, rawValue] of Object.entries(entry)) {
      if (!rawValue) continue;

      const lowerKey = key.toLowerCase();
      const baseWeight =
        PUBLICATION_WEIGHTS.get(lowerKey) ||
        (lowerKey.includes('publish')
          ? 70
          : lowerKey.includes('modified')
            ? 45
            : lowerKey.includes('update')
              ? 40
              : lowerKey.includes('date')
                ? 35
                : 0);

      if (!baseWeight) continue;

      const date = parseDateValue(rawValue);
      if (!date) continue;

      const candidate = buildCandidate({
        date,
        raw: rawValue,
        source: `meta:${key}`,
        weight: baseWeight,
        provenance: 'pagemap',
      });

      if (candidate) candidates.push(candidate);
    }
  }

  const entityKeys = ['newsarticle', 'article', 'blogposting', 'report'];
  for (const key of entityKeys) {
    const list = Array.isArray(pagemap[key]) ? pagemap[key] : pagemap[key] ? [pagemap[key]] : [];

    for (const item of list) {
      if (!item || typeof item !== 'object') continue;

      for (const [innerKey, rawValue] of Object.entries(item)) {
        if (!rawValue) continue;
        const lowerKey = innerKey.toLowerCase();
        if (!['datepublished', 'datemodified', 'datecreated'].includes(lowerKey)) continue;

        const weight = lowerKey === 'datepublished' ? 88 : lowerKey === 'datecreated' ? 70 : 60;
        const date = parseDateValue(rawValue);
        if (!date) continue;

        const candidate = buildCandidate({
          date,
          raw: rawValue,
          source: `${key}:${innerKey}`,
          weight,
          provenance: 'pagemap',
        });
        if (candidate) candidates.push(candidate);
      }
    }
  }

  return candidates;
};

const extractSnippetCandidate = (formattedResult) => {
  if (!formattedResult || !formattedResult.snippet) return null;

  const snippet = formattedResult.snippet.replace(/[\u2026\u2009]/g, ' ').trim();
  const patterns = [
    /\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+\d{1,2},\s+\d{4}\b/,
    /\b\d{1,2}\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+\d{4}\b/,
  ];

  for (const pattern of patterns) {
    const match = snippet.match(pattern);
    if (match) {
      const date = parseDateValue(match[0]);
      if (date) {
        return buildCandidate({
          date,
          raw: match[0],
          source: 'snippet',
          weight: 35,
          provenance: 'snippet',
        });
      }
    }
  }

  const relativeMatch = snippet.match(/\b(about\s+)?\d{1,3}\s+(hour|day|week|month|year)s?\s+ago\b/i);
  if (relativeMatch) {
    const date = parseDateValue(relativeMatch[0]);
    if (date) {
      return buildCandidate({
        date,
        raw: relativeMatch[0],
        source: 'snippet-relative',
        weight: 32,
        provenance: 'snippet',
      });
    }
  }

  return null;
};

const extractUrlCandidate = (formattedResult) => {
  if (!formattedResult || !formattedResult.link) return null;
  try {
    const url = new URL(formattedResult.link);
    const segments = url.pathname.split('/').filter(Boolean);
    for (const segment of segments) {
      const yearMatch = segment.match(/^(20\d{2})$/);
      if (yearMatch) {
        const year = Number.parseInt(yearMatch[1], 10);
        if (!Number.isFinite(year)) continue;
        const monthIndex = segments.findIndex((s) => s === segment) + 1;
        const monthSegment = segments[monthIndex];
        let month = 1;
        let day = 1;
        if (monthSegment && /^(0?[1-9]|1[0-2]|jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)$/i.test(monthSegment)) {
          const parsedMonth = Number.parseInt(monthSegment, 10);
          if (Number.isFinite(parsedMonth)) {
            month = parsedMonth;
          } else {
            const monthNames = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'sept', 'oct', 'nov', 'dec'];
            const idx = monthNames.findIndex((name) => name === monthSegment.slice(0, 3).toLowerCase());
            if (idx >= 0) month = idx + 1;
          }
          const daySegment = segments[monthIndex + 1];
          if (daySegment && /^\d{1,2}$/.test(daySegment)) {
            day = Number.parseInt(daySegment, 10);
          }
        }
        const isoGuess = new Date(Date.UTC(year, month - 1, day));
        if (Number.isFinite(isoGuess.getTime())) {
          return buildCandidate({
            date: isoGuess,
            raw: `${year}${month ? `-${String(month).padStart(2, '0')}` : ''}${day ? `-${String(day).padStart(2, '0')}` : ''}`,
            source: 'url-path',
            weight: 20,
            provenance: 'url',
          });
        }
      }
    }
  } catch (_error) {
    return null;
  }
  return null;
};

const resolveSearchPublication = (rawItem, formattedResult) => {
  const candidates = [...extractPagemapCandidates(rawItem)];
  const snippetCandidate = extractSnippetCandidate(formattedResult);
  if (snippetCandidate) candidates.push(snippetCandidate);
  const urlCandidate = extractUrlCandidate(formattedResult);
  if (urlCandidate) candidates.push(urlCandidate);

  const best = pickBestCandidate(candidates);
  return { best, candidates };
};

const resolveExtractionPublication = (extraction) => {
  if (!extraction || !extraction.publicationMetadata) {
    return { best: null, candidates: [] };
  }

  const meta = extraction.publicationMetadata;
  const candidates = [];
  if (meta.publishedAt) {
    const publishedDate = parseDateValue(meta.publishedAt);
    if (publishedDate) {
      const candidate = buildCandidate({
        date: publishedDate,
        raw: meta.publishedAtRaw || meta.publishedAt,
        source: meta.publishedAtSource || 'extractor:publicationMetadata',
        weight: 120,
        provenance: 'extraction',
      });
      if (candidate) candidates.push(candidate);
    }
  }
  if (meta.modifiedAt) {
    const modifiedDate = parseDateValue(meta.modifiedAt);
    if (modifiedDate) {
      const candidate = buildCandidate({
        date: modifiedDate,
        raw: meta.modifiedAtRaw || meta.modifiedAt,
        source: meta.modifiedAtSource || 'extractor:modified',
        weight: 65,
        provenance: 'extraction',
      });
      if (candidate) candidates.push(candidate);
    }
  }

  const best = pickBestCandidate(candidates);
  return { best, candidates };
};

const coercePublication = (searchPublication, extractionPublication) => {
  const candidates = [];
  if (searchPublication && searchPublication.best) candidates.push(searchPublication.best);
  if (extractionPublication && extractionPublication.best) candidates.push(extractionPublication.best);
  const best = pickBestCandidate(candidates);
  return { best, candidates };
};

module.exports = {
  resolveSearchPublication,
  resolveExtractionPublication,
  coercePublication,
};
