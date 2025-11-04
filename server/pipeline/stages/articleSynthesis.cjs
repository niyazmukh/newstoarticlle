const crypto = require('crypto');
const constants = require('../../constants.cjs');
const { rateLimitedGenerateContent } = require('../../genai/client.cjs');
const { saveJsonToFile } = require('../../utils/fileStorage.cjs');
const { createStageEmitter } = require('../utils/stageEmitter.cjs');

const makeId = () => {
  if (crypto && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(16).slice(2, 10)}`;
};

const generateArticle = async (thesis, outline, enrichedBriefing, emitStage, opts = {}) => {
  console.log('[Pipeline] Synthesizing final article');
  const stage = createStageEmitter('articleSynthesis', emitStage);
  stage.start();

  const prompt = constants.FINAL_ARTICLE_PROMPT
    .replace('{THESIS}', thesis)
    .replace('{OUTLINE}', outline.map((p) => `- ${p}`).join('\n'))
    .replace('{RESEARCH_SUMMARIES}', enrichedBriefing)
    .replace('{ARTICLE_STYLE_GUIDE}', constants.ARTICLE_STYLE_GUIDE);

  try {
    let response;
    let modelUsed = constants.PRO_MODEL;
    const startTs = Date.now();

    try {
      response = await rateLimitedGenerateContent({
        model: constants.PRO_MODEL,
        contents: prompt,
        signal: opts && opts.signal,
      });
    } catch (error) {
      console.warn('[Pipeline] pro model call failed, retrying with flash model:', error && error.message ? error.message : error);
      modelUsed = constants.FLASH_MODEL;
      response = await rateLimitedGenerateContent({
        model: constants.FLASH_MODEL,
        contents: prompt,
        signal: opts && opts.signal,
      });
    }

    const durationMs = Date.now() - startTs;
    const text = response.text || '';
    const articleText = text.trim().replace(/^```(?:json|text)?\s*|```\s*$/g, '');

    stage.success({ length: articleText.length, modelUsed, durationMs });
    console.log(`[Pipeline] Article generation completed with ${modelUsed} in ${durationMs}ms`);

    let id = null;
    try {
      id = makeId();
      saveJsonToFile('articles', `${id}.json`, {
        id,
        article: articleText,
        createdAt: new Date().toISOString(),
        modelUsed,
        durationMs,
      });
    } catch (error) {
      console.warn('[Pipeline] Failed to persist generated article snapshot:', error && error.message ? error.message : error);
    }

    return { id, article: articleText };
  } catch (error) {
    stage.failure(error);
    console.error('[Pipeline] Article generation failed:', error);
    throw new Error('Failed to generate the article.');
  }
};

module.exports = {
  generateArticle,
};
