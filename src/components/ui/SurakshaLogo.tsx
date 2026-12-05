import React from 'react';

interface SurakshaLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
  inverted?: boolean;
}

export const SurakshaLogo: React.FC<SurakshaLogoProps> = ({
  size = 'md',
  showText = true,
  inverted = false,
}) => {
  const iconDim = size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-10 h-10' : 'w-8 h-8';

  return (
    <div className="inline-flex items-center gap-2.5 shrink-0">
      <svg
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={iconDim}
        aria-hidden="true"
      >
        <path
          d="M20 3L6 8.6V19.2C6 28.1 11.9 35.8 20 38C28.1 35.8 34 28.1 34 19.2V8.6L20 3Z"
          fill={inverted ? '#12A6A0' : '#102A43'}
          className="dark:fill-[#12A6A0]"
        />
        <path
          d="M20 6.2L9 10.6V19.1C9 26.2 13.7 32.4 20 34.4C26.3 32.4 31 26.2 31 19.1V10.6L20 6.2Z"
          fill={inverted ? '#102A43' : '#173B57'}
          className="dark:fill-[#102A43]"
        />
        {/* Medical continuity cross + dependency node arc */}
        <rect x="18" y="12.5" width="4" height="14" rx="1.2" fill="#FFFFFF" />
        <rect x="13" y="17.5" width="14" height="4" rx="1.2" fill="#FFFFFF" />
        <circle cx="13.5" cy="13" r="1.8" fill="#12A6A0" />
        <circle cx="26.5" cy="13" r="1.8" fill="#F28C38" />
        <circle cx="20" cy="29.5" r="1.8" fill="#26966F" />
      </svg>
      {showText && (
        <span
          className={`font-display font-bold tracking-tight whitespace-nowrap ${
            size === 'sm' ? 'text-base' : size === 'lg' ? 'text-xl' : 'text-lg'
          } ${inverted ? 'text-white' : 'text-[#102A43] dark:text-white'}`}
        >
          SURAKSHA
        </span>
      )}
    </div>
  );
};
