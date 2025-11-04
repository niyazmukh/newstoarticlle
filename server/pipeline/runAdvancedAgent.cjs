const constants = require('../constants.cjs');
const { performInitialExploration } = require('./stages/initialExploration.cjs');
const { generateOutline } = require('./stages/outline.cjs');
const { performTargetedResearch } = require('./stages/targetedResearch.cjs');
const { generateArticle } = require('./stages/articleSynthesis.cjs');
const { generateImagePrompt } = require('./stages/imagePrompt.cjs');
const { searchNews } = require('../../services/newsApiService.cjs');
const { fetchEventIntelligence } = require('../../services/eventRegistryService.cjs');
const { createStageEmitter } = require('./utils/stageEmitter.cjs');

const runAdvancedAgent = async (topicQuery, onProgress, emitStage, opts = {}) => {
  const signal = opts && opts.signal ? opts.signal : null;
  const checkAbort = () => {
    if (signal && signal.aborted) {
      const abortError = new Error('Aborted');
      abortError.name = 'AbortError';
      throw abortError;
    }
  };

  const initialExplorationStage = createStageEmitter('initialExploration', emitStage);
  const outlineStage = createStageEmitter('outlineGeneration', emitStage);
  const targetedResearchStage = createStageEmitter('targetedResearch', emitStage);
  const researchSections = [];

  const appendSection = (id, title, body) => {
    if (!body) {
      return;
    }
    const trimmed = String(body).trim();
    if (!trimmed) {
      return;
    }
    researchSections.push({
      id,
      title,
      body: trimmed,
    });
  };

  const joinSections = (sections) =>
    sections
      .filter(Boolean)
      .map((section) => `## ${section.title}\n${section.body}`)
      .join('\n\n---\n\n');

  console.log('🔍 STAGE 1: Multi-source initial research');
  initialExplorationStage.start({ topicQuery });
  onProgress(`Collecting Stage 1 research from Google Programmable Search, NewsAPI, and EventRegistry...`);

  let googleSearchResult;
  let newsApiResult;
  let eventRegistryResult;
  let stageOneResults;

  const eventRegistryQuery = (constants.EVENT_REGISTRY_QUERY && String(constants.EVENT_REGISTRY_QUERY).trim()) || topicQuery || constants.NEWS_API_QUERY;

  try {
    const [explorationResult, newsResult, eventResult] = await Promise.all([
      performInitialExploration(topicQuery, { ...opts, signal }),
      searchNews(constants.NEWS_API_QUERY, { signal }),
      fetchEventIntelligence(eventRegistryQuery, { query: eventRegistryQuery, signal }),
    ]);

    googleSearchResult = explorationResult;
    newsApiResult = newsResult;
    eventRegistryResult = eventResult;

    stageOneResults = {
      googleSearch: googleSearchResult,
      newsApi: newsApiResult,
      eventRegistry: eventRegistryResult,
    };

    initialExplorationStage.success({
      googleSearch: googleSearchResult.metrics || null,
      newsApi: newsApiResult.metrics || null,
      eventRegistry: eventRegistryResult.metrics || null,
    });

    console.log('✅ Stage 1 data collection complete.');
    [
      ['Google Search', googleSearchResult],
      ['NewsAPI', newsApiResult],
      ['EventRegistry', eventRegistryResult],
    ].forEach(([label, result]) => {
      if (result && result.metrics) {
        console.log(`📈 Stage 1 metrics [${label}]:`, result.metrics);
      }
    });

    appendSection('initial-exploration', 'Gemini Web Search Summary', googleSearchResult.text);
    appendSection('googlesearch-digest', 'Google Search Articles Digest', googleSearchResult.fullArticleDigest);
    appendSection('newsapi-digest', 'NewsAPI Articles Digest', newsApiResult.fullArticleDigest || newsApiResult.text);
    appendSection('eventregistry-digest', 'EventRegistry Articles Digest', eventRegistryResult.fullArticleDigest || eventRegistryResult.text);
  } catch (error) {
    initialExplorationStage.failure(error);
    throw error;
  }

  const combinedResearchText = joinSections(researchSections);

  console.log('🧠 STAGE 2: Generate thesis and outline');
  checkAbort();
  outlineStage.start();
  onProgress('Formulating thesis and article outline...');

  let outlineResult;
  try {
    outlineResult = await generateOutline(combinedResearchText, { ...opts, signal });
    outlineStage.success({ points: outlineResult.outline?.length || 0 });
    console.log('✅ Thesis and outline generated:', outlineResult);
  } catch (error) {
    outlineStage.failure(error);
    throw error;
  }

  console.log('🔬 STAGE 3: Targeted research');
  checkAbort();
  targetedResearchStage.start({ total: outlineResult.outline.length });
  const targetedResearchResults = [];
  try {
    for (let i = 0; i < outlineResult.outline.length; i++) {
      const point = outlineResult.outline[i];
      checkAbort();
      targetedResearchStage.emit('progress', { index: i, total: outlineResult.outline.length, point });
      onProgress(`[${i + 1}/${outlineResult.outline.length}] Researching: "${point}"`);
      console.log(`🔍 Researching point ${i + 1}/${outlineResult.outline.length}: "${point}"`);
      const result = await performTargetedResearch(point, { ...opts, signal });
      targetedResearchStage.emit('item_success', { index: i, point });
      onProgress(`[${i + 1}/${outlineResult.outline.length}] Completed research for: "${point}"`);
      targetedResearchResults.push({ ...result, sourcePoint: point });
    }
    targetedResearchStage.success({ completed: targetedResearchResults.length });
    console.log('✅ Targeted research complete.');
  } catch (error) {
    targetedResearchStage.failure(error);
    throw error;
  }

  const targetedBriefingSections = targetedResearchResults.map((result, index) => ({
    id: `targeted-${index}`,
    title: `Targeted Evidence — ${result.sourcePoint}`,
    body: String(result.text || '').trim(),
  }));

  targetedBriefingSections.forEach((section) => appendSection(section.id, section.title, section.body));

  const finalBriefingText = joinSections(researchSections);

  const geminiSources = targetedResearchResults.flatMap((result) => result.sources);
  const allSources = [
    ...(googleSearchResult?.sources || []),
    ...(newsApiResult?.sources || []),
    ...(eventRegistryResult?.sources || []),
    ...geminiSources,
  ];
  const uniqueSources = Array.from(
    new Map(
      allSources
        .filter((source) => source && source.web && source.web.uri)
        .map((source) => [source.web.uri, source])
    ).values()
  );

  return {
    researchResult: {
      text: finalBriefingText,
      sources: uniqueSources,
      sections: researchSections,
    },
    outlineResult,
    stageOneResults,
  };
};

module.exports = {
  runAdvancedAgent,
  generateArticle,
  generateImagePrompt,
};
