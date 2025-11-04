const { GoogleGenAI } = require('@google/genai');
const constants = require('../constants.cjs');
const { sleep } = require('../utils/async.cjs');

let client;
const requestTimestamps = [];

const ensureClient = () => {
  if (client) return client;
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('Gemini API key not found. Please set the GEMINI_API_KEY environment variable.');
  }
  client = new GoogleGenAI({ apiKey });
  return client;
};

const parseRetryDelayMs = (err) => {
  try {
    const details = err?.error?.details || err?.details || [];
    for (const d of details) {
      if (d && typeof d === 'object') {
        if ((d['@type'] || '').includes('RetryInfo') && d.retryDelay) {
          const raw = String(d.retryDelay);
          const match = raw.match(/([0-9.]+)s/);
          if (match) return Math.ceil(parseFloat(match[1]) * 1000);
        }
        if (d.retryDelay && typeof d.retryDelay === 'string') {
          const match = d.retryDelay.match(/([0-9.]+)s/);
          if (match) return Math.ceil(parseFloat(match[1]) * 1000);
        }
      }
    }
  } catch (e) {
    // ignore parse errors
  }
  return null;
};

const isTransientError = (error) => {
  const statusCode = error?.status || error?.error?.code || null;
  if (statusCode === 429 || statusCode === 503) return true;
  const message = String(error?.message || '').toLowerCase();
  return /quota|unavailable|overload|temporar/.test(message);
};

const rateLimitedGenerateContent = async (params) => {
  const ai = ensureClient();
  const now = Date.now();
  console.log(`🔄 Checking rate limit at ${new Date(now).toISOString()}`);

  while (requestTimestamps.length > 0 && now - requestTimestamps[0] > constants.PER_MILLISECONDS) {
    requestTimestamps.shift();
  }

  if (requestTimestamps.length >= constants.MAX_REQUESTS_PER_MINUTE) {
    const oldestRequestTime = requestTimestamps[0];
    const timeToWait = (oldestRequestTime + constants.PER_MILLISECONDS) - now;
    console.log(`⏳ Rate limit reached. ${requestTimestamps.length} requests in window. Waiting ${Math.round(timeToWait / 1000)}s...`);
    await sleep(timeToWait, params && params.signal);
  }

  const MAX_GENERATE_RETRIES = 5;
  let attempt = 0;

  while (attempt < MAX_GENERATE_RETRIES) {
    attempt += 1;
    requestTimestamps.push(Date.now());
    console.log(`📤 Making API call (attempt ${attempt}). Total requests in window: ${requestTimestamps.length}`);

    try {
      if (params && params.signal && params.signal.aborted) {
        throw new Error('Aborted');
      }
      const response = await ai.models.generateContent(params);
      console.log(`✅ API call successful for model: ${params && params.model ? params.model : 'unknown'}`);
      return response;
    } catch (error) {
      if (error && (error.name === 'AbortError' || /aborted/i.test(String(error.message || '')))) {
        console.warn('⚠️ generateContent aborted by signal');
        throw error;
      }

      console.error(`❌ API call failed (attempt ${attempt}):`, error);

      if (!isTransientError(error)) {
        throw error;
      }

      if (attempt >= MAX_GENERATE_RETRIES) {
        console.error('⚠️ Max retries reached for generateContent. Throwing error.');
        error.attempts = attempt;
        throw error;
      }

      const retryDelayMs = parseRetryDelayMs(error);
      let waitMs = retryDelayMs;
      if (!waitMs) {
        const base = 1000;
        const exp = Math.min(60 * 1000, base * Math.pow(2, attempt));
        const jitter = Math.floor(Math.random() * 1000);
        waitMs = exp + jitter;
      }

      console.log(`⏳ Received transient error. Waiting ${Math.round(waitMs / 1000)}s before retrying...`);
      await sleep(waitMs, params && params.signal);
    }
  }

  throw new Error('Failed to generate content after retries');
};

module.exports = {
  ensureClient,
  rateLimitedGenerateContent,
};
