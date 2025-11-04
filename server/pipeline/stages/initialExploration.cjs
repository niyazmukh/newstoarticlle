const constants = require('../../constants.cjs');
const { rateLimitedGenerateContent } = require('../../genai/client.cjs');
const { fetchSearchArticles } = require('../../../services/googleSearch/pipeline.cjs');
const { saveJsonToFile, sanitizeFileName } = require('../../utils/fileStorage.cjs');

const performInitialExploration = async (topicQuery, opts = {}) => {
  console.log('🌐 Performing initial web search exploration');
  try {
    // Step 1: Perform Google Programmable Search and extract full articles
    console.log(`🔍 Executing Google Search for: "${topicQuery}"`);
    const searchData = await fetchSearchArticles(topicQuery, {
      minFullBodyArticles: 20, // Target at least 30 articles with full body text
      maxResults: 100, // Fetch up to API limit if needed
      batchSize: 10, // Results per API call
      dateRestrict: 'd7', // Last 7 days only
      sort: 'date', // Sort by date to get newest first
      safe: 'off',
      minLength: 500, // Increased to filter out short landing pages
      concurrency: 5, // Increased parallel extractions for speed
      recencyWindowDays: 7, // Will be applied AFTER reaching target
      filterNewsOnly: true, // NEW: Filter to news-like URLs only
      signal: opts && opts.signal,
    });

    const { searchResponse, formattedResults, articles, cleanedArticles, fullArticleDigest, sources, metrics, removedArticles = [], meta } = searchData;

    if (removedArticles.length) {
      console.log(`🧹 Initial exploration filtered out ${removedArticles.length} stale Google result(s).`);
    }

    // Save raw search response for debugging/reference
    if (searchResponse) {
      const fileSafeTopic = sanitizeFileName(topicQuery).slice(0, 60) || 'topic';
      saveJsonToFile('googlesearch', `googlesearch_initial_${Date.now()}_${fileSafeTopic}.json`, searchResponse);
    }

    if (!formattedResults.length) {
      console.warn('⚠️ No search results found for the topic');
      return {
        text: `No recent search results found for "${topicQuery}". This may indicate limited recent news or developments on this topic.`,
        sources: [],
        articles: [],
        cleanedArticles: [],
        fullArticleDigest: 'No Google search articles available for this topic.',
        metrics,
        formattedResults: [],
        removedArticles,
      };
    }

    // Build search results text for the prompt
    const searchResultsText = formattedResults.map((result, index) => {
      return `
[${index + 1}] ${result.title}
URL: ${result.link}
Source: ${result.displayLink}
Snippet: ${result.snippet}
`;
    }).join('\n---\n');

    console.log(`✅ Found ${formattedResults.length} search results. Analyzing with Gemini...`);

    // Step 2: Pass search results to Gemini for analysis and synthesis
    const prompt = constants.INITIAL_EXPLORATION_PROMPT
      .replace('{TOPIC}', topicQuery)
      .replace('{SEARCH_RESULTS}', searchResultsText);

    const response = await rateLimitedGenerateContent({
      model: constants.FLASH_MODEL,
      contents: prompt,
      config: {
        // No googleSearch tool needed anymore - we provide the search results
      },
      signal: opts && opts.signal,
    });

    // Extract sources from search results
    console.log('✅ Initial exploration completed');
    return {
      text: response.text,
      sources,
      articles,
      cleanedArticles,
      fullArticleDigest,
      metrics,
      removedArticles,
      meta,
      formattedResults,
    };
  } catch (error) {
    console.error('❌ Error during initial exploration:', error);
    const msg = error && error.message ? error.message : String(error);
    throw new Error(`Failed to perform initial exploration: ${msg}`);
  }
};

module.exports = {
  performInitialExploration,
};


