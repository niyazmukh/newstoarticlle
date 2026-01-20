import React, { useMemo } from 'react';
import type { StoryCluster, OutlinePayload } from '../shared/types';

interface StoryClustersProps {
  clusters: StoryCluster[];
  outline: OutlinePayload | null;
}

const StoryClusters: React.FC<StoryClustersProps> = ({ clusters, outline }) => {
  const usedClusterIds = useMemo(() => {
    if (!outline) {
      return new Set<string>();
    }
    return new Set(outline.outline.flatMap((point) => point.supports || []));
  }, [outline]);

  return (
    <section className="bg-slate-900/60 border border-slate-800 rounded-xl p-6 shadow">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-200">Story clusters</h2>
          <p className="text-sm text-slate-400">Clustered sources from unified retrieval.</p>
        </div>
        <span className="text-sm text-slate-400">{clusters.length} clusters</span>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {clusters.map((cluster) => {
          const representative = cluster.representative;
          const isUsed = usedClusterIds.has(cluster.clusterId);
          const published = representative.publishedAt?.split('T')[0] ?? 'Unknown date';
          const cardClass = isUsed
            ? 'rounded-lg border border-blue-500/70 bg-blue-500/10 p-4 transition'
            : 'rounded-lg border border-slate-800 bg-slate-950/40 p-4 transition';
          return (
            <article key={cluster.clusterId} className={cardClass}>
              <div className="flex items-start justify-between">
                <h3 className="text-base font-semibold text-slate-100 pr-3">{representative.title}</h3>
                {isUsed && <span className="text-xs font-semibold text-blue-300">In outline</span>}
              </div>
              <p className="mt-2 text-sm text-slate-400">{representative.excerpt}</p>
              <dl className="mt-4 text-xs text-slate-400 space-y-1">
                <div className="flex justify-between">
                  <dt className="font-medium text-slate-300">Source</dt>
                  <dd>{representative.sourceName ?? representative.sourceHost}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="font-medium text-slate-300">Published</dt>
                  <dd>{published}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="font-medium text-slate-300">Members</dt>
                  <dd>{cluster.members.length}</dd>
                </div>
              </dl>
              <div className="mt-3 space-y-1">
                {cluster.citations.slice(0, 4).map((citation) => (
                  <a
                    key={citation.url}
                    href={citation.url}
                    target="_blank"
                    rel="noreferrer"
                    className="block text-xs text-blue-300 hover:text-blue-200 truncate"
                  >
                    {citation.title}
                  </a>
                ))}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
};

export default StoryClusters;
