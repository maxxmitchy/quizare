import React, { useId } from 'react';

interface QuizareLogoMarkProps {
  className?: string;
  /**
   * 'auto' adapts stroke richness between light and dark page themes.
   * 'dark-surface' always uses the luminous champagne-gold & slate-sage palette for dark backgrounds.
   */
  tone?: 'auto' | 'dark-surface';
}

export const QuizareLogoMark: React.FC<QuizareLogoMarkProps> = ({
  className = 'h-7 w-7',
  tone = 'auto',
}) => {
  const uid = useId().replace(/:/g, '');
  const darkGradId = `quizare-logo-gold-dark-${uid}`;
  const lightGradId = `quizare-logo-gold-light-${uid}`;

  const isAlwaysDark = tone === 'dark-surface';

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      data-testid="quizare-logo-mark"
    >
      <defs>
        <linearGradient id={darkGradId} x1="5" y1="4" x2="27" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#EBD094" />
          <stop offset="55%" stopColor="#D7B168" />
          <stop offset="100%" stopColor="#C19248" />
        </linearGradient>
        <linearGradient id={lightGradId} x1="5" y1="4" x2="27" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#C9964D" />
          <stop offset="55%" stopColor="#AE7833" />
          <stop offset="100%" stopColor="#8E5D22" />
        </linearGradient>
      </defs>

      {isAlwaysDark ? (
        <>
          <circle
            cx="15"
            cy="15"
            r="6.1"
            stroke="#6C7B76"
            strokeWidth="1.65"
          />
          <circle
            cx="15"
            cy="15"
            r="10.25"
            stroke={`url(#${darkGradId})`}
            strokeWidth="2.3"
          />
          <line
            x1="17.8"
            y1="17.8"
            x2="25.9"
            y2="25.9"
            stroke={`url(#${darkGradId})`}
            strokeWidth="2.55"
            strokeLinecap="round"
          />
        </>
      ) : (
        <>
          {/* Light mode strokes */}
          <g className="dark:hidden">
            <circle
              cx="15"
              cy="15"
              r="6.1"
              stroke="#3B5B51"
              strokeOpacity="0.68"
              strokeWidth="1.65"
            />
            <circle
              cx="15"
              cy="15"
              r="10.25"
              stroke={`url(#${lightGradId})`}
              strokeWidth="2.3"
            />
            <line
              x1="17.8"
              y1="17.8"
              x2="25.9"
              y2="25.9"
              stroke={`url(#${lightGradId})`}
              strokeWidth="2.55"
              strokeLinecap="round"
            />
          </g>

          {/* Dark mode strokes */}
          <g className="hidden dark:inline">
            <circle
              cx="15"
              cy="15"
              r="6.1"
              stroke="#6C7B76"
              strokeWidth="1.65"
            />
            <circle
              cx="15"
              cy="15"
              r="10.25"
              stroke={`url(#${darkGradId})`}
              strokeWidth="2.3"
            />
            <line
              x1="17.8"
              y1="17.8"
              x2="25.9"
              y2="25.9"
              stroke={`url(#${darkGradId})`}
              strokeWidth="2.55"
              strokeLinecap="round"
            />
          </g>
        </>
      )}
    </svg>
  );
};
