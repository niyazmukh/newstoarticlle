const constants = require('../../constants.cjs');
const { rateLimitedGenerateContent } = require('../../genai/client.cjs');
const { saveJsonToFile, sanitizeFileName } = require('../../utils/fileStorage.cjs');

const performTargetedResearch = async (outlinePoint, opts = {}) => {
  console.log(`🔍 Performing targeted research for: "${outlinePoint}"`);
  try {
    const prompt = constants.TARGETED_RESEARCH_PROMPT.replace('{OUTLINE_POINT}', outlinePoint);
    const response = await rateLimitedGenerateContent({
      model: constants.FLASH_MODEL,
      contents: prompt,
      config: {
        tools: [{ googleSearch: {} }],
      },
      signal: opts && opts.signal,
    });

    const fileSafePoint = sanitizeFileName(outlinePoint).slice(0, 80) || 'outline_point';
    saveJsonToFile('googlesearch', `googlesearch_targeted_${Date.now()}_${fileSafePoint}.json`, response);

    const groundingChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
    const sources = groundingChunks
      .filter((chunk) => chunk?.web?.uri && chunk?.web?.title)
      .map((chunk) => ({
        web: {
          uri: chunk.web.uri,
          title: chunk.web.title,
        },
      }));

    console.log(`✅ Targeted research completed. Found ${sources.length} sources.`);
    return { text: response.text, sources };
  } catch (error) {
    console.error(`❌ Error during targeted research for "${outlinePoint}":`, error);
    throw new Error(`Failed to perform targeted research on "${outlinePoint}".`);
  }
};

module.exports = {
  performTargetedResearch,
};
