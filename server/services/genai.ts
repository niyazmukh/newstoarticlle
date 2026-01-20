import { GoogleGenAI } from '@google/genai';
import type { AppConfig } from '../config/config';
import { sleep } from '../utils/async';

let client: GoogleGenAI | null = null;
const requestTimestamps: number[] = [];

export const ensureGeminiClient = (config: AppConfig): GoogleGenAI => {
  if (client) {
    return client;
  }

  if (!config.llm.apiKey) {
    throw new Error('GEMINI_API_KEY missing in environment');
  }

  client = new GoogleGenAI({
    apiKey: config.llm.apiKey,
  });

  return client;
};

const parseRetryDelayMs = (error: unknown): number | null => {
  try {
    const details = (error as any)?.error?.details || (error as any)?.details || [];
    for (const detail of details) {
      if (!detail || typeof detail !== 'object') {
        continue;
      }
      const infoType = (detail['@type'] ?? '') as string;
      if (infoType.includes('RetryInfo') && detail.retryDelay) {
        const match = String(detail.retryDelay).match(/([0-9.]+)s/);
        if (match) {
          return Math.ceil(Number(match[1]) * 1000);
        }
      }
      if (typeof detail.retryDelay === 'string') {
        const match = detail.retryDelay.match(/([0-9.]+)s/);
        if (match) {
          return Math.ceil(Number(match[1]) * 1000);
        }
      }
    }
  } catch (err) {
    // ignore parse failures
  }
  return null;
};

export const isTransientError = (error: unknown): boolean => {
  const code = (error as any)?.status ?? (error as any)?.error?.code ?? null;
  if (code === 429 || code === 503) {
    return true;
  }
  const message = String((error as any)?.message ?? '').toLowerCase();
  return /quota|unavailable|overload|temporar/.test(message);
};

export interface GenerateContentParams {
  model: string;
  contents: unknown;
  config?: Record<string, unknown>;
  responseMimeType?: string;
  tools?: unknown;
  safetySettings?: unknown;
  signal?: AbortSignal;
}

export const rateLimitedGenerateContent = async <T>(
  config: AppConfig,
  params: GenerateContentParams,
): Promise<T> => {
  const ai = ensureGeminiClient(config);
  const windowMs = 60_000;
  // Hard cap: never exceed 10 RPM regardless of config
  const rpm = Math.max(1, Math.min(10, Number(config.llm.requestsPerMinute) || 10));

  // Rate limit gate: recompute time and prune after any waiting.
  while (true) {
    const now = Date.now();
    while (requestTimestamps.length > 0 && now - requestTimestamps[0] > windowMs) {
      requestTimestamps.shift();
    }

    if (requestTimestamps.length < rpm) {
      break;
    }

    const oldest = requestTimestamps[0];
    const waitMs = Math.max(0, oldest + windowMs - now);
    if (waitMs <= 0) {
      break;
    }
    await sleep(waitMs, params.signal);
  }

  const maxAttempts = 5;
  let attempt = 0;

  while (attempt < maxAttempts) {
    attempt += 1;
    requestTimestamps.push(Date.now());

    try {
      if (params.signal?.aborted) {
        throw new Error('Aborted');
      }

      const response = await ai.models.generateContent(params as any);
      return response as unknown as T;
    } catch (error) {
      if (error instanceof Error && /aborted/i.test(error.message)) {
        throw error;
      }
      if (!isTransientError(error)) {
        throw error instanceof Error ? error : new Error(String(error));
      }
      if (attempt >= maxAttempts) {
        throw error instanceof Error ? error : new Error(String(error));
      }
      const retryDelayMs = parseRetryDelayMs(error);
      const backoff = retryDelayMs ?? (Math.min(60_000, 1_000 * 2 ** attempt) + Math.floor(Math.random() * 1_000));
      await sleep(backoff, params.signal);
    }
  }

  throw new Error('Failed to generate content after retries');
};

/**
 * Best-effort extractor for the textual payload from Google GenAI generateContent responses.
 * Handles multiple SDK shapes and mime-types, including inlineData for application/json.
 */
export const extractGenerateContentText = (response: any): string | undefined => {
  try {
    // Newer SDK: response.response.text()
    const maybeTextFn = (response as any)?.response?.text;
    if (typeof maybeTextFn === 'function') {
      const text = maybeTextFn.call((response as any).response);
      if (typeof text === 'string' && text.trim()) return text;
    }
  } catch {
    // ignore
  }

  // Common convenience shapes
  const candidates: Array<string | undefined> = [
    typeof (response as any)?.text === 'string' ? (response as any).text : undefined,
    typeof (response as any)?.outputText === 'string' ? (response as any).outputText : undefined,
    typeof (response as any)?.output === 'string' ? (response as any).output : undefined,
  ];
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim()) return c;
  }

  // Inspect candidates/parts (older/newer shapes)
  const partsFrom = (obj: any): any[] => {
    if (!obj) return [];
    const cands = obj.response?.candidates ?? obj.candidates ?? [];
    const out: any[] = [];
    for (const cand of cands) {
      const parts = cand?.content?.parts ?? [];
      for (const p of parts) out.push(p);
    }
    return out;
  };

  const parts = partsFrom(response);
  if (parts.length) {
    const chunks: string[] = [];
    for (const p of parts) {
      if (typeof p?.text === 'string') {
        chunks.push(p.text);
        continue;
      }
      const inline = (p as any)?.inlineData;
      if (inline && typeof inline?.data === 'string') {
        try {
          const decoded = Buffer.from(inline.data, 'base64').toString('utf8');
          if (decoded && decoded.trim()) chunks.push(decoded);
        } catch {
          // ignore base64 errors
        }
        continue;
      }
      // Structured args (function calls) – stringify for diagnostics
      if ((p as any)?.functionCall?.args && typeof (p as any).functionCall.args === 'object') {
        try {
          chunks.push(JSON.stringify((p as any).functionCall.args));
        } catch {
          // ignore
        }
      }
    }
    const joined = chunks.join("\n").trim();
    if (joined) return joined;
  }

  return undefined;
};
