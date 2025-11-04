const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: '.env.local' });

const constants = require('./server/constants.cjs');
const { ensureClient } = require('./server/genai/client.cjs');
const { runAdvancedAgent, generateArticle, generateImagePrompt } = require('./server/pipeline/runAdvancedAgent.cjs');

const app = express();
const port = constants.PORT || 3001;

app.use(cors());
app.use(express.json({ limit: '1mb' }));

app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
  next();
});

if (!process.env.GEMINI_API_KEY) {
  console.error('ERROR: GEMINI_API_KEY not found in environment variables');
  throw new Error('Gemini API key not found. Please set the GEMINI_API_KEY environment variable.');
}

try {
  ensureClient();
} catch (error) {
  const message = error && error.message ? error.message : String(error);
  console.error('ERROR: Failed to initialize Gemini client:', message);
  throw error;
}

console.log(`🚀 Backend server starting with rate limit: ${constants.MAX_REQUESTS_PER_MINUTE} requests per minute`);

const setupSse = (res, { label, onClose } = {}) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }

  let closed = false;
  const controller = new AbortController();
  const heartbeatInterval = setInterval(() => {
    if (closed) {
      return;
    }
    try {
      res.write(': heartbeat\n\n');
    } catch (error) {
      // ignore write failures on heartbeat
    }
  }, constants.HEARTBEAT_INTERVAL_MS);

  const close = () => {
    if (closed) {
      return;
    }
    closed = true;
    clearInterval(heartbeatInterval);
    try {
      controller.abort();
    } catch (error) {
      // ignore abort failures
    }
    try {
      res.end();
    } catch (error) {
      // ignore end failures
    }
  };

  res.on('close', () => {
    close();
    if (typeof onClose === 'function') {
      try {
        onClose();
      } catch (error) {
        // ignore onClose failures
      }
    }
  });

  const sendEvent = (name, data) => {
    if (closed) {
      return;
    }
    try {
      const payload = typeof data === 'string' ? data : JSON.stringify(data);
      res.write(`event: ${name}\n`);
      res.write(`data: ${payload}\n\n`);
    } catch (error) {
      console.error(`❌ Failed to send SSE event${label ? ` (${label})` : ''}:`, error && error.message ? error.message : error);
      close();
      throw error;
    }
  };

  return { controller, sendEvent, close };
};

app.post('/api/generate-article-stream', async (req, res) => {
  const { controller, sendEvent, close } = setupSse(res, {
    label: 'generate-article',
    onClose: () => console.log('🔌 generate-article-stream client disconnected'),
  });

  try {
    const { thesis, outline, enrichedBriefing } = req.body || {};
    if (!thesis || !Array.isArray(outline) || outline.length === 0 || !enrichedBriefing) {
      const message = 'Invalid payload. Expected thesis, outline, and enrichedBriefing.';
      sendEvent('fatal', { error: message });
      return;
    }

    const { id, article } = await generateArticle(
      thesis,
      outline,
      enrichedBriefing,
      (payload) => sendEvent('stage', payload),
      { signal: controller.signal }
    );

    sendEvent('result', { id, article });
  } catch (error) {
    const message = error && error.message ? error.message : String(error);
    console.error('❌ generate-article-stream failed:', message);
    try {
      sendEvent('fatal', { error: message });
    } catch (emitError) {
      console.error('⚠️ Unable to emit fatal event for generate-article-stream:', emitError && emitError.message ? emitError.message : emitError);
    }
  } finally {
    close();
  }
});

app.post('/api/generate-image-prompt-stream', async (req, res) => {
  const { controller, sendEvent, close } = setupSse(res, {
    label: 'generate-image',
    onClose: () => console.log('🔌 generate-image-prompt-stream client disconnected'),
  });

  try {
    const { articleContent } = req.body || {};
    if (!articleContent) {
      const message = 'Invalid payload. Expected articleContent.';
      sendEvent('fatal', { error: message });
      return;
    }

    const prompt = await generateImagePrompt(
      articleContent,
      (payload) => sendEvent('stage', payload),
      { signal: controller.signal }
    );

    sendEvent('result', { prompt });
  } catch (error) {
    const message = error && error.message ? error.message : String(error);
    console.error('❌ generate-image-prompt-stream failed:', message);
    try {
      sendEvent('fatal', { error: message });
    } catch (emitError) {
      console.error('⚠️ Unable to emit fatal event for generate-image-prompt-stream:', emitError && emitError.message ? emitError.message : emitError);
    }
  } finally {
    close();
  }
});

app.get('/api/run-agent-stream', async (req, res) => {
  const topicQuery = String(req.query.topicQuery || req.query.topic || '').trim();
  console.log(`🔌 SSE client connected for topic: ${topicQuery || '<empty>'}`);

  const { controller, sendEvent, close } = setupSse(res, {
    label: 'run-agent',
    onClose: () => console.log('🔌 run-agent client disconnected'),
  });

  try {
    if (!topicQuery) {
      const message = 'Missing topic query.';
      sendEvent('fatal', { error: message });
      return;
    }

  const result = await runAdvancedAgent(
      topicQuery,
      (message) => sendEvent('progress', message),
      (stagePayload) => sendEvent('stage', stagePayload),
      { signal: controller.signal }
    );

    sendEvent('result', result);
  } catch (error) {
    const message = error && error.message ? error.message : String(error);
    console.error('❌ run-agent-stream failed:', message);
    try {
      sendEvent('fatal', { error: message });
    } catch (emitError) {
      console.error('⚠️ Unable to emit fatal event for run-agent-stream:', emitError && emitError.message ? emitError.message : emitError);
    }
  } finally {
    close();
  }
});

app.get('/api/article/:id', (req, res) => {
  try {
    const id = String(req.params.id || '').trim();
    if (!id) {
      return res.status(400).json({ error: 'Missing id' });
    }

    const filePath = path.join(__dirname, 'raw_data', 'articles', `${id}.json`);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'Not found' });
    }

    const raw = fs.readFileSync(filePath, 'utf8');
    try {
      return res.json(JSON.parse(raw));
    } catch (error) {
      return res.type('text').send(raw);
    }
  } catch (error) {
    const message = error && error.message ? error.message : String(error);
    console.error('❌ Error retrieving article:', message);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

app.get('/api/constants', (req, res) => {
  try {
    const exposed = {
      B2B_ECOMMERCE_QUERY: constants.B2B_ECOMMERCE_QUERY,
      NEWS_API_QUERY: constants.NEWS_API_QUERY,
      DEFAULT_TOPIC_QUERY: constants.NEWS_API_QUERY,
    };
    res.json(exposed);
  } catch (error) {
    const message = error && error.message ? error.message : String(error);
    console.error('❌ Failed to serve constants:', message);
    res.status(500).json({ error: 'Failed to load constants' });
  }
});

app.use((req, res) => {
  res.status(404).json({ error: 'Not Found' });
});

app.listen(port, () => {
  console.log(`🚀 Backend server running on http://localhost:${port}`);
});
