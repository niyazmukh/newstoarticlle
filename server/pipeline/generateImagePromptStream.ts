import type { AppConfig } from '../config/config';
import type { SseStream } from '../http/sse';
import { makeStageEmitter } from './stageEmitter';
import { generateImagePrompt } from './imagePrompt';
import { createLogger } from '../obs/logger';
import { saveRunArtifact } from '../persistence/store';

export interface GenerateImagePromptStreamArgs {
  body: unknown;
  config: AppConfig;
  stream: SseStream;
  signal?: AbortSignal;
}

interface ImagePromptRequestBody {
  runId: string;
  article: string;
}

const isImagePromptRequest = (value: unknown): value is ImagePromptRequestBody =>
  !!value && typeof (value as ImagePromptRequestBody).runId === 'string' && typeof (value as ImagePromptRequestBody).article === 'string';

export const handleGenerateImagePromptStream = async ({ body, config, stream, signal }: GenerateImagePromptStreamArgs): Promise<void> => {
  if (!isImagePromptRequest(body)) {
    stream.sendJson('fatal', { error: 'Invalid payload for image prompt generation' });
    stream.close();
    return;
  }

  const logger = createLogger(config);
  const stage = makeStageEmitter(body.runId, 'imagePrompt', (event) => stream.send(event));

  try {
    stage.start({ message: 'Creating image prompt brief' });
    const result = await generateImagePrompt({
      runId: body.runId,
      article: body.article,
      config,
      logger,
      signal,
    });

    await saveRunArtifact(config, body.runId, 'image_prompt', result);

    stage.success({ data: { runId: body.runId, prompt: result.prompt } });
    stream.close();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.error('Image prompt generation failed', { runId: body.runId, error: message });
    stage.failure(error);
    stream.sendJson('fatal', { error: message });
    stream.close();
  }
};
