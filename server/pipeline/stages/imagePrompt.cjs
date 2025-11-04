const constants = require('../../constants.cjs');
const { rateLimitedGenerateContent } = require('../../genai/client.cjs');
const { createStageEmitter } = require('../utils/stageEmitter.cjs');

const generateImagePrompt = async (articleContent, emitStage, opts = {}) => {
  console.log('[Pipeline] Generating image prompt for article');
  const stage = createStageEmitter('imagePromptGeneration', emitStage);
  stage.start();
  try {
    const prompt = constants.IMAGE_PROMPT_GENERATION_PROMPT.replace('{ARTICLE_CONTENT}', articleContent || '');
    const response = await rateLimitedGenerateContent({
      model: constants.FLASH_MODEL,
      contents: prompt,
      signal: opts && opts.signal,
    });

    const text = response.text || '';
    const promptText = text.trim().replace(/^```(?:json|text)?\s*|```\s*$/g, '');

    stage.success({ length: promptText.length });
    return promptText;
  } catch (error) {
    stage.failure(error);
    throw error;
  }
};

module.exports = {
  generateImagePrompt,
};
