const constants = require('../../constants.cjs');
const { rateLimitedGenerateContent } = require('../../genai/client.cjs');
const { sleep } = require('../../utils/async.cjs');

const generateOutline = async (preliminaryResearch, opts = {}) => {
  console.log('📋 Generating thesis and outline');
  const maxAttempts = 2;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    console.log(`🔄 Attempt ${attempt}/${maxAttempts} for outline generation`);
    try {
      const prompt = constants.HYPOTHESIS_AND_OUTLINE_PROMPT.replace('{PRELIMINARY_RESEARCH}', preliminaryResearch);
      const response = await rateLimitedGenerateContent({
        model: constants.FLASH_MODEL,
        contents: prompt,
        config: {},
        signal: opts && opts.signal,
      });

      const jsonString = response.text.trim().replace(/^```json\s*|```\s*$/g, '');
      console.log(`📄 Raw response length: ${jsonString.length} characters`);
      console.log(`📄 Raw response (first 200 chars): ${jsonString.substring(0, 200)}`);
      console.log(`📄 Raw response (last 200 chars): ${jsonString.substring(Math.max(0, jsonString.length - 200))}`);

      if (!jsonString) {
        throw new Error('Outline generation returned an empty response from the model.');
      }

      const result = JSON.parse(jsonString);
      console.log('✅ JSON parsed successfully');
      console.log('📋 Parsed result keys:', Object.keys(result));
      console.log(`📋 Thesis type: ${typeof result.thesis}, length: ${result.thesis?.length || 0}`);
      console.log(`📋 Outline type: ${typeof result.outline}, isArray: ${Array.isArray(result.outline)}, length: ${result.outline?.length || 0}`);

      if (result && result.thesis && Array.isArray(result.outline) && result.outline.length > 0) {
        console.log(`✅ Valid outline generated: ${result.outline.length} points`);
        console.log('📋 Outline points:', result.outline.slice(0, 3).map((p) => `${p.substring(0, 50)}...`));
        return result;
      }

      console.log('⚠️ Invalid JSON structure details:');
      console.log(`   - Has thesis: ${!!result.thesis} (${typeof result.thesis})`);
      console.log(`   - Outline is array: ${Array.isArray(result.outline)}`);
      console.log(`   - Outline length: ${result.outline?.length || 'N/A'}`);
      if (result.outline && !Array.isArray(result.outline)) {
        console.log(`   - Outline type: ${typeof result.outline}, value:`, result.outline);
      }
      throw new Error('Outline generation returned a valid JSON but with an invalid or incomplete format.');
    } catch (error) {
      console.error(`❌ Attempt ${attempt}/${maxAttempts} failed:`, error.message);
      if (attempt === maxAttempts) {
        let detailedMessage = 'Failed to generate article thesis and outline after multiple attempts.';
        if (error instanceof SyntaxError) {
          detailedMessage += ' The model returned a response that was not valid JSON.';
        } else if (error instanceof Error) {
          detailedMessage += ` Details: ${error.message}`;
        }
        throw new Error(detailedMessage);
      }
      console.log('⏳ Waiting 2 seconds before retry...');
      await sleep(2000 * attempt, opts && opts.signal);
    }
  }
  throw new Error('Failed to generate article thesis and outline after all attempts.');
};

module.exports = {
  generateOutline,
};
