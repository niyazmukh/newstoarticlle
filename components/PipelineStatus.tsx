import React from 'react';
import type { StageName } from '../shared/types';
import {
  LoaderIcon,
  CheckCircleIcon,
  XCircleIcon,
  CompassIcon,
  ListBulletIcon,
  LightBulbIcon,
  BookOpenIcon,
  PhotographIcon,
  SparklesIcon,
} from './icons';

export type StageUiStatus = 'idle' | 'loading' | 'success' | 'error';

interface StageDescriptor {
  stage: StageName;
  status: StageUiStatus;
}

interface PipelineStatusProps {
  stages: StageDescriptor[];
}

const stageMeta: Record<StageName, { label: string; icon: React.ReactNode }> = {
  retrieval: { label: 'Retrieval', icon: <CompassIcon className="w-6 h-6" /> },
  ranking: { label: 'Clustering', icon: <SparklesIcon className="w-6 h-6" /> },
  outline: { label: 'Outline', icon: <ListBulletIcon className="w-6 h-6" /> },
  targetedResearch: { label: 'Evidence', icon: <LightBulbIcon className="w-6 h-6" /> },
  synthesis: { label: 'Synthesis', icon: <BookOpenIcon className="w-6 h-6" /> },
  imagePrompt: { label: 'Image Prompt', icon: <PhotographIcon className="w-6 h-6" /> },
};

const StatusIndicator: React.FC<{ status: StageUiStatus; label: string; icon: React.ReactNode }> = ({
  status,
  label,
  icon,
}) => {
  const baseClasses = 'flex items-center justify-center w-12 h-12 rounded-full transition';

  const content = (() => {
    switch (status) {
      case 'loading':
        return <LoaderIcon className="w-5 h-5 animate-spin text-white" />;
      case 'success':
        return <CheckCircleIcon className="w-5 h-5 text-white" />;
      case 'error':
        return <XCircleIcon className="w-5 h-5 text-white" />;
      default:
        return React.isValidElement(icon)
          ? React.cloneElement(icon, {
              className: `${icon.props.className ?? ''} text-slate-300`,
            })
          : icon;
    }
  })();

  const wrapperClass = (() => {
    switch (status) {
      case 'loading':
        return `${baseClasses} bg-blue-600`;
      case 'success':
        return `${baseClasses} bg-green-600`;
      case 'error':
        return `${baseClasses} bg-red-600`;
      default:
        return `${baseClasses} bg-slate-800 border border-slate-700`;
    }
  })();

  const labelColor =
    status === 'success'
      ? 'text-green-300'
      : status === 'error'
      ? 'text-red-300'
      : status === 'loading'
      ? 'text-white'
      : 'text-slate-300';

  return (
    <div className="flex flex-col items-center text-center w-24">
      <div className={wrapperClass}>{content}</div>
      <p className={`mt-2 font-semibold text-xs ${labelColor}`}>{label}</p>
    </div>
  );
};

const PipelineStatus: React.FC<PipelineStatusProps> = ({ stages }) => {
  if (!stages.length) {
    return null;
  }

  return (
    <section className="bg-slate-900/60 border border-slate-800 rounded-xl p-6">
      <h2 className="text-lg font-semibold text-slate-200 mb-4">Pipeline status</h2>
      <div className="flex items-start justify-center flex-wrap gap-4">
        {stages.map(({ stage, status }) => {
          const meta = stageMeta[stage];
          return <StatusIndicator key={stage} status={status} label={meta.label} icon={meta.icon} />;
        })}
      </div>
    </section>
  );
};

export default PipelineStatus;
