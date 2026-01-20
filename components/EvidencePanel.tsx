import React from 'react';
import type { EvidenceItem } from '../shared/types';

interface EvidencePanelProps {
  evidence: EvidenceItem[];
}

const EvidencePanel: React.FC<EvidencePanelProps> = ({ evidence }) => {
  if (!evidence.length) {
    return null;
  }

  return (
    <section className="bg-slate-900/60 border border-slate-800 rounded-xl p-6 shadow">
      <h2 className="text-lg font-semibold text-slate-200 mb-4">Evidence digest</h2>
      <div className="space-y-4">
        {evidence.map((item) => (
          <article key={item.outlineIndex} className="border border-slate-800 rounded-lg p-4 bg-slate-950/30">
            <header className="mb-2">
              <p className="text-xs uppercase tracking-wide text-slate-400">Outline point {item.outlineIndex + 1}</p>
              <h3 className="text-sm font-semibold text-slate-100">{item.point}</h3>
            </header>
            <p className="text-sm text-slate-300 whitespace-pre-wrap">{item.digest}</p>
            <div className="mt-3 space-y-1 text-xs text-blue-300">
              {item.citations.map((citation) => (
                <a
                  key={`${item.outlineIndex}-${citation.id}-${citation.url}`}
                  href={citation.url}
                  target="_blank"
                  rel="noreferrer"
                  className="block hover:text-blue-200"
                >
                  [{citation.id}] {citation.title} - {citation.source}
                </a>
              ))}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
};

export default EvidencePanel;
