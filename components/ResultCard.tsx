import React from 'react';

interface ResultCardProps {
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}

const ResultCard: React.FC<ResultCardProps> = ({ title, icon, children }) => {
  return (
    <div className="bg-gray-800/50 backdrop-blur-sm border border-gray-700 rounded-xl shadow-lg w-full">
      <div className="flex items-center p-4 border-b border-gray-700">
        {icon}
        <h2 className="text-xl font-bold text-gray-200 ml-3">{title}</h2>
      </div>
      <div className="p-6 text-gray-300 text-sm leading-relaxed">
        {children}
      </div>
    </div>
  );
};

export default ResultCard;
