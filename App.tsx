import React, { useState, useCallback, useEffect, useMemo } from 'react';
import type { PipelineStageStatus, GroundingSource, StageOneResults, StageOneSourceResult, StageOneMetrics } from './types';
// B2B_ECOMMERCE_QUERY is loaded at runtime from the server to ensure the
// server-side `server/constants.cjs` is the single source of truth.
// This avoids bundling server-side constants into the client bundle.
import { runAdvancedAgent, generateArticle, generateImagePrompt } from './services/geminiService';
import { DEFAULT_TOPIC_QUERY } from './shared/defaultTopicQuery';
import PipelineStatus from './components/PipelineStatus';
import ResultCard from './components/ResultCard';
import { LoaderIcon, LightBulbIcon, BookOpenIcon, SparklesIcon, ListBulletIcon, CompassIcon } from './components/icons';

const App: React.FC = () => {
  const initialStatus: PipelineStageStatus = {
    initialExploration: 'idle',
    outlineGeneration: 'idle',
    targetedResearch: 'idle',
    articleSynthesis: 'idle',
    imagePromptGeneration: 'idle',
  };
  const [pipelineStatus, setPipelineStatus] = useState<PipelineStageStatus>(initialStatus);
  const [enrichedBriefing, setEnrichedBriefing] = useState<string>('');
  const [researchSources, setResearchSources] = useState<GroundingSource[]>([]);
  const [stageOneResults, setStageOneResults] = useState<StageOneResults | null>(null);
  const [articleThesis, setArticleThesis] = useState<string>('');
  const [articleOutline, setArticleOutline] = useState<string[]>([]);
  const [finalArticle, setFinalArticle] = useState<string>('');
  const [imagePrompt, setImagePrompt] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [loadingMessage, setLoadingMessage] = useState<string>('');
  const [hasRuntimeConstants, setHasRuntimeConstants] = useState<boolean>(false);

  const resetState = () => {
    setIsLoading(true);
    setError('');
    setEnrichedBriefing('');
    setResearchSources([]);
  setStageOneResults(null);
    setArticleThesis('');
    setArticleOutline([]);
    setFinalArticle('');
    setImagePrompt('');
    setPipelineStatus(initialStatus);
  };

  // Client-side hold of the server-provided constants
  const [b2bQuery, setB2bQuery] = useState<string>('');

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const res = await fetch('/api/constants');
        if (!res.ok) throw new Error('Failed to fetch constants');
        const data = await res.json();
        if (!mounted) return;
        const runtimeTopic =
          (data && typeof data.DEFAULT_TOPIC_QUERY === 'string' && data.DEFAULT_TOPIC_QUERY.trim() && String(data.DEFAULT_TOPIC_QUERY)) ||
          (data && typeof data.NEWS_API_QUERY === 'string' && data.NEWS_API_QUERY.trim() && String(data.NEWS_API_QUERY)) ||
          (data && typeof data.B2B_ECOMMERCE_QUERY === 'string' && data.B2B_ECOMMERCE_QUERY.trim() && String(data.B2B_ECOMMERCE_QUERY)) ||
          '';
        const topic = runtimeTopic && runtimeTopic.trim() ? runtimeTopic : DEFAULT_TOPIC_QUERY;
        setB2bQuery(topic);
        setHasRuntimeConstants(true);
      } catch (e) {
        console.error('Failed to load runtime constants:', e);
        if (!mounted) return;
  setB2bQuery(DEFAULT_TOPIC_QUERY);
        setHasRuntimeConstants(true);
      }
    })();
    return () => { mounted = false; };
  }, []);

  const handleStartPipeline = useCallback(async () => {
    resetState();

    try {
      // Advanced Agent Stages
      setPipelineStatus(prev => ({ ...prev, initialExploration: 'loading' }));
  const topicQuery = b2bQuery && b2bQuery.trim() ? b2bQuery : DEFAULT_TOPIC_QUERY;
      const agentResult = await runAdvancedAgent(
        topicQuery,
        (message) => {
          // Human-readable progress messages for the loading indicator
          setLoadingMessage(message);
        },
        (stagePayload) => {
          // Structured stage events: { stage, status, meta }
          const { stage, status } = stagePayload as { stage: string; status: string };
          setPipelineStatus(prev => {
            const next = { ...prev };
            if (stage === 'initialExploration') {
              if (status === 'loading') next.initialExploration = 'loading';
              if (status === 'success') next.initialExploration = 'success';
              if (status === 'error') next.initialExploration = 'error';
            }
            if (stage === 'outlineGeneration') {
              if (status === 'loading') next.outlineGeneration = 'loading';
              if (status === 'success') next.outlineGeneration = 'success';
              if (status === 'error') next.outlineGeneration = 'error';
            }
            if (stage === 'targetedResearch') {
              if (status === 'loading') next.targetedResearch = 'loading';
              if (status === 'progress') next.targetedResearch = 'loading';
              if (status === 'item_success') {
                // keep it loading until overall success
              }
              if (status === 'success') next.targetedResearch = 'success';
              if (status === 'error') next.targetedResearch = 'error';
            }
            return next;
          });
        }
      );
  setEnrichedBriefing(agentResult.researchResult.text);
  setResearchSources(agentResult.researchResult.sources);
  setStageOneResults(agentResult.stageOneResults);
      setArticleThesis(agentResult.outlineResult.thesis);
      setArticleOutline(agentResult.outlineResult.outline);
      setPipelineStatus(prev => ({ ...prev, targetedResearch: 'success' }));

      // Article Generation Stage
      setLoadingMessage('Synthesizing final article...');
      setPipelineStatus(prev => ({ ...prev, articleSynthesis: 'loading' }));
      const article = await generateArticle(
        agentResult.outlineResult.thesis,
        agentResult.outlineResult.outline,
        agentResult.researchResult.text
      );
      setFinalArticle(article);
      setPipelineStatus(prev => ({ ...prev, articleSynthesis: 'success' }));
      
      // Image Prompt Generation Stage
      setLoadingMessage('Crafting image prompt...');
      setPipelineStatus(prev => ({...prev, imagePromptGeneration: 'loading' }));
      const prompt = await generateImagePrompt(article);
      setImagePrompt(prompt);
      setPipelineStatus(prev => ({...prev, imagePromptGeneration: 'success' }));
      // Explicitly set all stages to success to ensure UI consistency after a successful run
      setPipelineStatus(prev => ({
        ...prev,
        initialExploration: 'success',
        outlineGeneration: 'success',
        targetedResearch: 'success',
        articleSynthesis: 'success',
        imagePromptGeneration: 'success',
      }));

    } catch (e) {
      const err = e as Error;
      setError(err.message || 'An unknown error occurred.');
      setPipelineStatus(prev => {
        const newStatus = {...prev};
        for (const key in newStatus) {
          if (newStatus[key as keyof PipelineStageStatus] === 'loading') {
            newStatus[key as keyof PipelineStageStatus] = 'error';
            break;
          }
        }
        return newStatus;
      });
    } finally {
      setIsLoading(false);
      setLoadingMessage('');
    }
  }, []);

  const renderStageOneSection = useCallback((label: string, result: StageOneSourceResult | null | undefined) => {
    if (!result) return null;
    const articleCount = result.cleanedArticles?.length ?? result.articles?.length ?? 0;

  const metricOrder: Array<{ key: keyof StageOneMetrics; label: string; formatter?: (value: number) => string }>
      = [
        { key: 'totalArticles', label: 'Total articles fetched' },
        { key: 'processedArticles', label: 'Articles processed' },
        { key: 'articlesWithBody', label: 'Articles with body' },
        { key: 'articlesWithExtractedBody', label: 'Articles with extracted body' },
        { key: 'newestArticleHours', label: 'Newest article age (hours)', formatter: (value) => `${value.toFixed(2)} h` },
        { key: 'oldestArticleHours', label: 'Oldest article age (hours)', formatter: (value) => `${value.toFixed(2)} h` },
      ];

    const metricRows = result.metrics
      ? metricOrder
          .map((entry) => {
            const rawValue = result.metrics ? result.metrics[entry.key] : null;
            if (rawValue === null || rawValue === undefined) return null;
            if (typeof rawValue === 'number' && entry.formatter) {
              return {
                label: entry.label,
                value: entry.formatter(rawValue),
              };
            }
            return {
              label: entry.label,
              value: typeof rawValue === 'number' ? rawValue.toString() : String(rawValue),
            };
          })
          .filter(Boolean)
      : [];

    const metaLabels: Record<string, string> = {
      lookbackDays: 'Lookback window (days)',
      articlesRequested: 'Articles requested',
      executedQuery: 'Executed query',
      originalQuery: 'Original query',
      requestedResults: 'Requested results',
      startIndex: 'Start index',
      dateRestrict: 'Date restrict',
      initialArticles: 'Initial articles scanned',
      selectedArticles: 'Articles selected',
    };

    const metaRows = result.meta ? Object.entries(result.meta)
      .filter(([key, value]) => key in metaLabels && value !== null && value !== undefined)
      .map(([key, value]) => ({ label: metaLabels[key], value: String(value) })) : [];

    return (
      <div className="space-y-3" key={label}>
        <div>
          <h3 className="text-base font-semibold text-gray-200">{label}</h3>
          <p className="text-sm text-gray-400">{articleCount} article{articleCount === 1 ? '' : 's'} processed</p>
        </div>
        {result.fullArticleDigest && (
          <details className="bg-gray-900/40 border border-gray-700/60 rounded-lg px-4 py-3 text-sm text-gray-300">
            <summary className="cursor-pointer text-gray-100 font-medium">View digest</summary>
            <div className="mt-3 whitespace-pre-wrap text-xs font-mono text-gray-300/90">
              {result.fullArticleDigest}
            </div>
          </details>
        )}
        {metricRows.length > 0 && (
          <div className="bg-gray-900/30 border border-gray-700/60 rounded-lg px-4 py-3 text-xs text-gray-300">
            <p className="uppercase tracking-wide text-gray-400 text-[11px] mb-2">Metrics Snapshot</p>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
              {metricRows.map((row) => (
                <div key={row.label}>
                  <dt className="text-gray-400">{row.label}</dt>
                  <dd className="font-mono text-[13px] text-gray-200">{row.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
        {metaRows.length > 0 && (
          <div className="bg-gray-900/30 border border-gray-700/60 rounded-lg px-4 py-3 text-xs text-gray-300">
            <p className="uppercase tracking-wide text-gray-400 text-[11px] mb-2">Source Metadata</p>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
              {metaRows.map((row) => (
                <div key={row.label}>
                  <dt className="text-gray-400">{row.label}</dt>
                  <dd className="font-mono text-[13px] text-gray-200 truncate" title={row.value}>{row.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </div>
    );
  }, []);

  const stageOneSections = useMemo(() => {
    if (!stageOneResults) return null;
    return [
      renderStageOneSection('Programmable Search (Google CSE)', stageOneResults.googleSearch),
      renderStageOneSection('NewsAPI', stageOneResults.newsApi),
      renderStageOneSection('EventRegistry', stageOneResults.eventRegistry),
    ].filter(Boolean);
  }, [stageOneResults, renderStageOneSection]);

  return (
    <div className="min-h-screen bg-gray-900 text-gray-100 font-sans p-4 sm:p-6 lg:p-8">
      <div className="max-w-4xl mx-auto">
        <header className="text-center mb-8">
          <h1 className="text-4xl sm:text-5xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-purple-500">
            Reflective AI Content Agent
          </h1>
          <p className="mt-4 text-lg text-gray-400 max-w-2xl mx-auto">
            This AI agent formulates a thesis, creates an article outline, then performs targeted research to gather evidence before writing the final content.
          </p>
        </header>

        <div className="bg-gray-800/50 backdrop-blur-sm border border-gray-700 p-6 rounded-xl shadow-2xl mb-8">
      <button
        onClick={handleStartPipeline}
        disabled={isLoading || !hasRuntimeConstants}
                className="w-full flex items-center justify-center px-8 py-4 text-lg font-bold text-white bg-gradient-to-r from-blue-500 to-purple-600 rounded-lg shadow-lg hover:from-blue-600 hover:to-purple-700 focus:outline-none focus:ring-4 focus:ring-blue-500/50 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-300"
            >
        {!hasRuntimeConstants ? (
                    <>
                        <LoaderIcon className="w-6 h-6 mr-3" />
            Loading runtime constants...
          </>
        ) : isLoading ? (
          <>
            <LoaderIcon className="w-6 h-6 mr-3" />
            {loadingMessage || 'Initializing agent...'}
                    </>
                ) : (
                    'Start Content Generation'
                )}
            </button>
        </div>

        <PipelineStatus status={pipelineStatus} />

        {error && (
            <div className="bg-red-900/50 border border-red-700 text-red-300 px-4 py-3 rounded-lg relative mb-6" role="alert">
                <strong className="font-bold">Error: </strong>
                <span className="block sm:inline">{error}</span>
            </div>
        )}

        <div className="space-y-8">
          {articleThesis && (
            <ResultCard title="Article Plan & Thesis" icon={<ListBulletIcon className="w-7 h-7 text-teal-300"/>}>
                <div className="mb-4">
                  <p className="font-semibold text-gray-200">Thesis:</p>
                  <p className="italic text-gray-300">"{articleThesis}"</p>
                </div>
                <div>
                   <p className="font-semibold text-gray-200">Outline:</p>
                   <ul className="list-disc list-inside mt-2 space-y-1 text-gray-300">
                      {articleOutline.map((point, i) => <li key={i}>{point}</li>)}
                   </ul>
                </div>
            </ResultCard>
          )}

          {stageOneSections && stageOneSections.length > 0 && (
            <ResultCard title="Stage 1 Research Digests" icon={<CompassIcon className="w-7 h-7 text-sky-300"/>}>
              <div className="space-y-6">
                {stageOneSections}
              </div>
            </ResultCard>
          )}

          {enrichedBriefing && (
            <ResultCard title="Targeted Research & Evidence" icon={<LightBulbIcon className="w-7 h-7 text-yellow-300"/>}>
                <div>
                    <div className="whitespace-pre-wrap font-mono text-xs">{enrichedBriefing}</div>
                    {researchSources.length > 0 && (
                        <div className="mt-6 pt-4 border-t border-gray-600 font-sans text-sm">
                            <h3 className="text-base font-semibold text-gray-200 mb-3">Reference Sources</h3>
                            <ul className="space-y-2">
                                {researchSources.map((source, index) => (
                                    <li key={index} className="flex items-start">
                                      <svg className="w-4 h-4 mr-2 mt-1 text-gray-500 flex-shrink-0" aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"></path></svg>
                                        <a 
                                            href={source.web.uri} 
                                            target="_blank" 
                                            rel="noopener noreferrer"
                                            className="text-blue-400 hover:text-blue-300 hover:underline"
                                        >
                                            {source.web.title}
                                        </a>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                </div>
            </ResultCard>
          )}

          {finalArticle && (
             <ResultCard title="Generated Article" icon={<BookOpenIcon className="w-7 h-7 text-blue-300"/>}>
                <div className="whitespace-pre-wrap font-sans">
                    {finalArticle}
                </div>
            </ResultCard>
          )}

          {imagePrompt && (
             <ResultCard title="Generated Image Prompt" icon={<SparklesIcon className="w-7 h-7 text-purple-300"/>}>
                <pre className="whitespace-pre-wrap font-mono text-xs bg-gray-900/50 p-4 rounded-lg border border-gray-700">
                    <code>
                      {imagePrompt}
                    </code>
                </pre>
            </ResultCard>
          )}
        </div>
      </div>
    </div>
  );
};

export default App;