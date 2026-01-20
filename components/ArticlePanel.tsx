import React, { useMemo } from 'react';
import type { ArticleGenerationResult } from '../shared/types';

interface ArticlePanelProps {
  article: ArticleGenerationResult['article'];
  imagePrompt: string;
  noveltyScore: number;
  warnings?: string[];
}

type Paragraph = string;

const splitArticle = (article: string): Paragraph[] => {
  return article.split(/\n+/).map((paragraph) => paragraph.trim()).filter(Boolean);
};

const ArticlePanel: React.FC<ArticlePanelProps> = ({ article, imagePrompt, noveltyScore, warnings }) => {
  const paragraphs = useMemo(() => splitArticle(article.article), [article.article]);
  const noveltyPercent = Math.round(noveltyScore * 100);
  const hasWarnings = Array.isArray(warnings) && warnings.length > 0;

  return (
    <section className="bg-slate-900/60 border border-slate-800 rounded-xl p-6 shadow space-y-6">
      <header>
        <h2 className="text-lg font-semibold text-slate-200">Final article</h2>
        <p className="text-sm text-slate-400">Novelty score {noveltyPercent}% vs previous week</p>
      </header>
      {hasWarnings && (
        <div className="rounded-lg border border-amber-400/40 bg-amber-500/10 p-4 text-sm text-amber-200">
          <p className="font-semibold text-amber-300 mb-2">Quality checks</p>
          <ul className="list-disc list-inside space-y-1">
            {warnings!.map((warning, idx) => (
              <li key={idx}>{warning}</li>
            ))}
          </ul>
        </div>
      )}
      <article className="prose prose-invert max-w-none">
        <h3>{article.title}</h3>
        {paragraphs.map((paragraph, idx) => (
          <p key={idx}>{paragraph}</p>
        ))}
      </article>
      <div>
        <h3 className="text-sm font-semibold text-slate-200 mb-2">Sources</h3>
        <ol className="text-xs text-blue-300 space-y-1">
          {article.sources.map((source) => (
            <li key={source.id}>
              [{source.id}] <a href={source.url} target="_blank" rel="noreferrer" className="hover:text-blue-200">{source.title}</a>
            </li>
          ))}
        </ol>
      </div>
      {imagePrompt && (
        <div>
          <h3 className="text-sm font-semibold text-slate-200 mb-2">Image prompt brief</h3>
          <pre className="bg-slate-950/50 border border-slate-800 rounded-lg p-4 text-xs overflow-auto whitespace-pre-wrap">{imagePrompt}</pre>
        </div>
      )}
    </section>
  );
};

export default ArticlePanel;

