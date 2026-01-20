import React from 'react';
import type { OutlinePayload } from '../shared/types';

interface OutlineWithCoverageProps {
  outline: OutlinePayload;
}

const OutlineWithCoverage: React.FC<OutlineWithCoverageProps> = ({ outline }) => {
  const coverageRatio = outline.coverage?.coverageRatio ?? 0;
  const coveragePercent = Math.round(coverageRatio * 100);

  return (
    <section className="bg-slate-900/60 border border-slate-800 rounded-xl p-6 shadow">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold text-slate-200">Thesis & outline</h2>
        <span className="text-xs text-slate-400">Coverage {coveragePercent}% ({outline.coverage?.usedClusterIds?.length ?? 0} clusters)</span>
      </div>
      <p className="text-slate-100 font-medium">{outline.thesis}</p>
      <ol className="mt-4 space-y-3 list-decimal list-inside text-sm text-slate-200">
        {outline.outline.map((point, index) => (
          <li key={index} className="bg-slate-950/40 border border-slate-800 rounded-lg px-4 py-3">
            <p className="font-semibold text-slate-100">{point.point}</p>
            {point.summary && <p className="mt-1 text-slate-300">{point.summary}</p>}
            <div className="mt-2 flex flex-wrap gap-2 text-xs text-blue-300">
              {(point.supports || []).map((clusterId) => (
                <span key={clusterId} className="inline-flex items-center px-2 py-1 rounded-full bg-blue-500/10 border border-blue-500/30">{clusterId}</span>
              ))}
            </div>
            {point.dates && point.dates.length > 0 && (
              <div className="mt-2 text-xs text-slate-400">Dates: {point.dates.join(', ')}</div>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
};

export default OutlineWithCoverage;
