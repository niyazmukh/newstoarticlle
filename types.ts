
export interface GroundingSource {
  web: {
    uri: string;
    title: string;
  };
}

export type Status = 'idle' | 'loading' | 'success' | 'error';

export interface PipelineStageStatus {
  initialExploration: Status;
  outlineGeneration: Status;
  targetedResearch: Status;
  articleSynthesis: Status;
  imagePromptGeneration: Status;
}

export interface StageOneArticle {
  title: string;
  url?: string;
  body?: string;
  excerpt?: string;
  publishedAt?: string | null;
  hasExtractedBody?: boolean;
}

export interface StageOneMetrics {
  totalArticles: number;
  processedArticles: number;
  articlesWithBody: number;
  articlesWithExtractedBody: number;
  newestArticleHours: number | null;
  oldestArticleHours: number | null;
}

export interface StageOneSourceResult {
  text: string;
  sources: GroundingSource[];
  fullArticleDigest?: string;
  articles?: StageOneArticle[];
  cleanedArticles?: StageOneArticle[];
  metrics?: StageOneMetrics | null;
  meta?: Record<string, unknown> | null;
  formattedResults?: unknown;
}

export interface StageOneResults {
  googleSearch: StageOneSourceResult | null;
  newsApi: StageOneSourceResult | null;
  eventRegistry: StageOneSourceResult | null;
}

export interface ResearchBriefingSection {
  id: string;
  title: string;
  body: string;
}

export interface ResearchResult {
  text: string;
  sources: GroundingSource[];
  sections?: ResearchBriefingSection[];
}

export interface OutlineResult {
  thesis: string;
  outline: string[];
}

export interface RunAgentResponse {
  researchResult: ResearchResult;
  outlineResult: OutlineResult;
  stageOneResults: StageOneResults;
}
