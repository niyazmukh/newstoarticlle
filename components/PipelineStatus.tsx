import React from 'react';
import type { PipelineStageStatus, Status } from '../types';
import { LoaderIcon, CheckCircleIcon, XCircleIcon, BookOpenIcon, PhotographIcon, CompassIcon, ListBulletIcon, LightBulbIcon } from './icons';


interface PipelineStatusProps {
  status: PipelineStageStatus;
}

const StatusIndicator: React.FC<{ status: Status; label: string; icon: React.ReactNode }> = ({ status, label, icon }) => {
  const getLabelColor = () => {
    switch (status) {
      case 'loading':
        return 'text-white';
      case 'success':
        return 'text-green-300';
      case 'error':
        return 'text-red-300';
      default:
        return 'text-gray-300';
    }
  };

  const getWrapperClasses = () => {
    // keep a consistent border presence so circles don't visually shift
    switch (status) {
      case 'loading':
        return 'bg-gradient-to-r from-blue-500 to-purple-600 border border-transparent shadow-sm';
      case 'success':
        return 'bg-green-600 border border-green-500';
      case 'error':
        return 'bg-red-600 border border-red-500';
      default:
        return 'bg-gray-700/50 border border-gray-600';
    }
  };

  const getStatusIcon = () => {
    const iconColor = status === 'success' || status === 'loading' || status === 'error' ? 'text-white' : 'text-gray-300';
    // standardize icon sizing so all icons have the same visual weight
    const sizeClass = 'w-5 h-5';
    switch (status) {
      case 'loading':
        return <LoaderIcon className={`${sizeClass} ${iconColor}`} />;
      case 'success':
        return <CheckCircleIcon className={`${sizeClass} ${iconColor}`} />;
      case 'error':
        return <XCircleIcon className={`${sizeClass} ${iconColor}`} />;
      default:
        // ensure provided icon inherits the color and size
        try {
          return React.isValidElement(icon)
            ? React.cloneElement(icon as React.ReactElement, { className: `${sizeClass} ${iconColor}` })
            : icon;
        } catch (e) {
          return icon;
        }
    }
  };

  return (
    <div className="flex flex-col items-center text-center w-24">
      <div className={`flex items-center justify-center w-12 h-12 rounded-full ${getWrapperClasses()}`}>
        {getStatusIcon()}
      </div>
      <p className={`mt-2 font-semibold text-xs ${getLabelColor()}`}>{label}</p>
    </div>
  );
};

const PipelineStatus: React.FC<PipelineStatusProps> = ({ status }) => {
  const getConnectorColor = (stageStatus: Status) => {
    return stageStatus === 'success' ? 'bg-green-500' : 'bg-gray-700';
  };

  const stages: Array<{ key: keyof PipelineStageStatus; label: string; icon: React.ReactNode }> = [
    { key: 'initialExploration', label: 'Exploration', icon: <CompassIcon className="w-6 h-6" /> },
    { key: 'outlineGeneration', label: 'Outline', icon: <ListBulletIcon className="w-6 h-6" /> },
    { key: 'targetedResearch', label: 'Targeted Research', icon: <LightBulbIcon className="w-6 h-6" /> },
    { key: 'articleSynthesis', label: 'Article Synthesis', icon: <BookOpenIcon className="w-6 h-6" /> },
    { key: 'imagePromptGeneration', label: 'Image Prompt', icon: <PhotographIcon className="w-6 h-6" /> },
  ];

  return (
    <div className="w-full mx-auto my-8">
      <div className="flex items-start justify-center">
        {stages.map((stage, index) => {
          const stageStatus = status[stage.key];
          const isLast = index === stages.length - 1;
          return (
            <React.Fragment key={stage.key as string}>
              <StatusIndicator status={stageStatus} label={stage.label} icon={stage.icon} />
              {!isLast && (
                <div className={`flex-1 h-1 mt-6 mx-2 rounded ${getConnectorColor(stageStatus)}`}></div>
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};

export default PipelineStatus;
