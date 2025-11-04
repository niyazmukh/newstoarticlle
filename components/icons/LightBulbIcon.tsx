
import React from 'react';

const LightBulbIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
    strokeWidth={1.5}
    stroke="currentColor"
    className={className}
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M12 18v-5.25m0 0a6.01 6.01 0 0 0 1.5-4.75m-1.5 4.75a6.01 6.01 0 0 1-1.5-4.75m1.5 4.75 3.75 3.75m-3.75-3.75L8.25 18m8.25-9.75a6 6 0 0 0-12 0"
    />
  </svg>
);

export default LightBulbIcon;
