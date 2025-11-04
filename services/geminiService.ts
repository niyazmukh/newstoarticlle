
import type { RunAgentResponse } from '../types';
import { streamSseRequest } from './sseClient';

// Allow overriding the API base from Vite env (VITE_API_BASE). Fallback to localhost for dev.
const API_BASE_URL = (import.meta as any).env?.VITE_API_BASE || 'http://localhost:3001/api';

/**
 * The main orchestrator for the new reflective AI agent.
 */
export const runAdvancedAgent = async (
  topicQuery: string,
  onProgress: (message: string) => void,
  onStage?: (payload: { stage: string; status: string; meta?: any }) => void
): Promise<RunAgentResponse> => {
  console.log('🎯 Starting advanced agent pipeline via SSE');

  return new Promise((resolve, reject) => {
    try {
      const url = `${API_BASE_URL}/run-agent-stream?topicQuery=${encodeURIComponent(topicQuery)}`;
      const es = new EventSource(url);

      es.onopen = () => {
        console.log('SSE connection opened to', url);
      };

      es.addEventListener('progress', (e: MessageEvent) => {
        try { onProgress(e.data); } catch (err) { console.warn('progress handler error', err); }
      });

      es.addEventListener('stage', (e: MessageEvent) => {
        try {
          const payload = JSON.parse(e.data);
          if (onStage) onStage(payload);
        } catch (err) {
          console.warn('Invalid stage payload', e.data, err);
        }
      });

      es.addEventListener('result', (e: MessageEvent) => {
        try {
          const data = JSON.parse(e.data);
          es.close();
          resolve(data);
        } catch (err) {
          es.close();
          reject(new Error('Failed to parse result event'));
        }
      });

      es.addEventListener('fatal', (e: MessageEvent) => {
        try {
          es.close();
          const payload = JSON.parse(e.data);
          reject(new Error(payload.error || 'Agent failed'));
        } catch (err) {
          es.close();
          reject(new Error(e.data || 'Agent failed'));
        }
      });

      es.onerror = (err) => {
        console.error('SSE error', err);
        try { es.close(); } catch (e) {}
        reject(new Error('SSE connection error'));
      };
    } catch (error) {
      reject(error as Error);
    }
  });
};

/**
 * Generates the final article based on the thesis, outline, and targeted research.
 */
export const generateArticle = async (
  thesis: string,
  outline: string[],
  enrichedBriefing: string
): Promise<string> => {
  console.log('📝 Generating article via backend');
  const url = `${API_BASE_URL}/generate-article-stream`;
  const article = await streamSseRequest<string>({
    url,
    body: { thesis, outline, enrichedBriefing },
    mapResult: (event, payload) => {
      if (event !== 'result') return undefined;
      if (payload && typeof payload === 'object' && payload !== null && 'article' in payload) {
        return String((payload as { article?: unknown }).article ?? '');
      }
      return typeof payload === 'string' ? payload : undefined;
    },
  });
  console.log('✅ Article generated successfully');
  return article;
};

/**
 * Generates a structured image prompt based on the final article content.
 */
export const generateImagePrompt = async (articleContent: string): Promise<string> => {
  console.log('🎨 Generating image prompt via backend');
  const url = `${API_BASE_URL}/generate-image-prompt-stream`;
  const prompt = await streamSseRequest<string>({
    url,
    body: { articleContent },
    mapResult: (event, payload) => {
      if (event !== 'result') return undefined;
      if (payload && typeof payload === 'object' && payload !== null && 'prompt' in payload) {
        return String((payload as { prompt?: unknown }).prompt ?? '');
      }
      return typeof payload === 'string' ? payload : undefined;
    },
  });
  console.log('✅ Image prompt generated successfully');
  return prompt;
};
