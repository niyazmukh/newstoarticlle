const tryParseJson = (value: string) => {
  const trimmed = value.trim();
  if (!trimmed) return '';
  try {
    return JSON.parse(trimmed);
  } catch (error) {
    return trimmed;
  }
};

const buildFetchInit = (method: string, body: unknown, headers: Record<string, string> | undefined): RequestInit => {
  if (!body) {
    return { method, headers };
  }

  if (typeof body === 'string') {
    return { method, headers, body };
  }

  const mergedHeaders = { 'Content-Type': 'application/json', ...(headers || {}) };
  return {
    method,
    headers: mergedHeaders,
    body: JSON.stringify(body),
  };
};

const parseFrame = (frame: string) => {
  const lines = frame.split(/\n/);
  let event = 'message';
  const dataLines: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith(':')) {
      continue;
    }
    if (line.startsWith('event:')) {
      event = line.replace(/^event:\s*/, '') || 'message';
      continue;
    }
    if (line.startsWith('data:')) {
      dataLines.push(line.replace(/^data:\s*/, ''));
    }
  }

  return { event, data: dataLines.join('\n') };
};

export interface StreamSseRequestOptions<T> {
  url: string;
  method?: 'GET' | 'POST';
  body?: unknown;
  headers?: Record<string, string>;
  mapResult: (event: string, payload: unknown) => T | undefined;
  onStageEvent?: (payload: unknown) => void;
  onFatal?: (error: string) => void;
  onEvent?: (event: string, payload: unknown) => void;
}

export const streamSseRequest = async <T>(options: StreamSseRequestOptions<T>): Promise<T> => {
  const method = options.method || 'POST';
  const response = await fetch(options.url, buildFetchInit(method, options.body, options.headers));

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`Failed to stream response: ${text.substring(0, 200)}`);
  }

  const reader = response.body?.getReader();
  if (!reader) {
    throw new Error('Streaming not supported by this response.');
  }

  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let result: T | undefined;
  let fatalError: Error | null = null;

  const handleEvent = (event: string, payload: unknown) => {
    if (options.onEvent) {
      try {
        options.onEvent(event, payload);
      } catch (error) {
        // Swallow observer errors so streaming continues.
      }
    }

    if (event === 'stage-event' && options.onStageEvent) {
      try {
        options.onStageEvent(payload);
      } catch (error) {
        // ignore observer errors
      }
    }

    if (event === 'fatal') {
      const message = typeof payload === 'string'
        ? payload
        : (payload && typeof payload === 'object' && 'error' in payload)
          ? String((payload as { error?: unknown }).error)
          : 'Stream reported a fatal error.';
      fatalError = new Error(message || 'Stream reported a fatal error.');
      if (options.onFatal) {
        try {
          options.onFatal(message);
        } catch (observerError) {
          // ignore observer failure
        }
      }
      return;
    }

    if (result === undefined) {
      try {
        const mapped = options.mapResult(event, payload);
        if (mapped !== undefined) {
          result = mapped;
        }
      } catch (error) {
        fatalError = error instanceof Error ? error : new Error(String(error));
      }
    }
  };

  const processBuffer = () => {
    buffer = buffer.replace(/\r\n/g, '\n');
    while (buffer.includes('\n\n')) {
      const idx = buffer.indexOf('\n\n');
      const frameRaw = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      const { event, data } = parseFrame(frameRaw);
      const payload = tryParseJson(data);
      handleEvent(event, payload);
      if (fatalError || (result !== undefined && !buffer.trim())) {
        break;
      }
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    buffer += decoder.decode(value, { stream: true });
    processBuffer();
    if (fatalError || result !== undefined) {
      try {
        await reader.cancel();
      } catch (error) {
        // Ignore cancellation failures to avoid masking the original outcome.
      }
      break;
    }
  }

  buffer += decoder.decode();

  if (buffer.trim()) {
    const { event, data } = parseFrame(buffer.trim());
    const payload = tryParseJson(data);
    handleEvent(event, payload);
  }

  if (fatalError) {
    throw fatalError;
  }

  if (result === undefined) {
    throw new Error('Stream completed without delivering a result.');
  }

  return result;
};




