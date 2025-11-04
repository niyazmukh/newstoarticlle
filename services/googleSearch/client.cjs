const axios = require('axios');
const { sleep } = require('../../server/utils/async.cjs');
const {
  GOOGLE_SEARCH_API_URL,
  API_LIMITS,
  RETRY_CONFIG,
} = require('./constants.cjs');

const parseRetryAfter = (error) => {
  try {
    const retryAfter = error?.response?.headers?.['retry-after'];
    if (retryAfter) {
      const seconds = Number.parseInt(retryAfter, 10);
      if (!Number.isNaN(seconds)) {
        return seconds * 1000;
      }
    }
  } catch (_error) {
    // Ignore parse failures
  }
  return null;
};

const isTransientError = (error) => {
  if (!error.response) {
    return true;
  }

  const status = error.response.status;
  return status === 429 || status >= 500;
};

const performSearch = async (query, options = {}) => {
  const apiKey = process.env.GOOGLESEARCH_API_KEY;
  const searchEngineId = process.env.GOOGLE_SEARCH_ENGINE_ID;

  if (!apiKey) {
    throw new Error('Google Search API key not found. Please set GOOGLESEARCH_API_KEY environment variable.');
  }

  if (!searchEngineId) {
    throw new Error('Google Search Engine ID not found. Please set GOOGLE_SEARCH_ENGINE_ID environment variable.');
  }

  const pageSize = Math.min(
    Math.max(1, options.num || API_LIMITS.MAX_RESULTS_PER_PAGE),
    API_LIMITS.MAX_RESULTS_PER_PAGE,
  );

  const params = {
    key: apiKey,
    cx: searchEngineId,
    q: query,
    num: pageSize,
    start: options.start || 1,
  };

  if (options.dateRestrict) params.dateRestrict = options.dateRestrict;
  if (options.safe) params.safe = options.safe;
  if (options.lr) params.lr = options.lr;
  if (options.gl) params.gl = options.gl;
  if (options.sort) params.sort = options.sort;

  let attempt = 0;

  while (attempt < RETRY_CONFIG.MAX_ATTEMPTS) {
    attempt += 1;
    try {
      console.log(`dY"? Google Search API call (attempt ${attempt}): "${params.q}"`);

      const axiosConfig = {
        params,
        timeout: 30000,
      };

      if (options.signal) {
        axiosConfig.signal = options.signal;
      }

      const debugUrl = `${GOOGLE_SEARCH_API_URL}?${new URLSearchParams(params).toString()}`;
      console.log(`dY"- Request URL: ${debugUrl.substring(0, 150)}...`);

      const response = await axios.get(GOOGLE_SEARCH_API_URL, axiosConfig);
      const data = response.data || {};
      data._request = {
        originalQuery: query,
        executedQuery: params.q,
        num: params.num,
        start: params.start,
        dateRestrict: params.dateRestrict || null,
        safe: params.safe || null,
        sort: params.sort || null,
      };

      console.log(`�o. Google Search API call successful. Found ${data.items?.length || 0} results.`);
      return data;
    } catch (error) {
      if (axios.isCancel(error) || error.name === 'CanceledError') {
        console.warn('�s��,? Google Search API call aborted by signal');
        throw new Error('Search aborted');
      }

      console.error(`�?O Google Search API call failed (attempt ${attempt}):`, error.message);

      if (!isTransientError(error)) {
        const status = error.response?.status;
        const message = error.response?.data?.error?.message || error.message;

        console.error('�?O Full error response:', JSON.stringify(error.response?.data, null, 2));

        if (status === 400) {
          let hint = '';
          if (message && message.includes('invalid argument')) {
            hint = ' (Hint: Check if Search Engine ID is correct and API is enabled in Google Cloud Console)';
          }
          throw new Error(`Invalid search request: ${message}${hint}`);
        } else if (status === 403) {
          throw new Error(`Access forbidden. Check API key and quota: ${message}`);
        } else if (status === 404) {
          throw new Error(`Search engine not found. Check GOOGLE_SEARCH_ENGINE_ID: ${message}`);
        }

        throw error;
      }

      if (attempt >= RETRY_CONFIG.MAX_ATTEMPTS) {
        console.error('�s��,? Max retries reached for Google Search API. Throwing error.');
        throw new Error(`Google Search API failed after ${RETRY_CONFIG.MAX_ATTEMPTS} attempts: ${error.message}`);
      }

      const retryAfter = parseRetryAfter(error);
      let waitMs = retryAfter;

      if (!waitMs) {
        waitMs = RETRY_CONFIG.INITIAL_DELAY_MS * Math.pow(2, attempt - 1);
        waitMs += Math.floor(Math.random() * 1000);
      }

      console.log(`�?3 Retrying after ${Math.round(waitMs / 1000)}s...`);
      await sleep(waitMs, options.signal);
    }
  }

  throw new Error('Failed to perform Google Search after retries');
};

const paginateResults = async (query, options = {}) => {
  const maxResults = Math.min(options.maxResults || 20, API_LIMITS.MAX_TOTAL_RESULTS);
  const resultsPerPage = Math.min(options.resultsPerPage || API_LIMITS.MAX_RESULTS_PER_PAGE, API_LIMITS.MAX_RESULTS_PER_PAGE);
  const allItems = [];

  let startIndex = 1;

  while (allItems.length < maxResults) {
    const response = await performSearch(query, {
      ...options,
      num: Math.min(resultsPerPage, maxResults - allItems.length),
      start: startIndex,
    });

    if (!response.items || response.items.length === 0) {
      break;
    }

    allItems.push(...response.items);
    startIndex += response.items.length;

    if (!response.queries?.nextPage) {
      break;
    }
  }

  return allItems;
};

const formatSearchResults = (searchResponse) => {
  if (!searchResponse || !searchResponse.items) {
    return [];
  }

  return searchResponse.items.map((item, index) => ({
    title: item.title || '',
    link: item.link || '',
    snippet: item.snippet || '',
    displayLink: item.displayLink || '',
    htmlSnippet: item.htmlSnippet || '',
    _rawIndex: index,
  }));
};

module.exports = {
  performSearch,
  paginateResults,
  formatSearchResults,
};
