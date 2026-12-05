import React from 'react';
import { useReducedMotion } from 'motion/react';

export const AnimatedBackground: React.FC = () => {
  const prefersReduced = useReducedMotion();

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
    >
      {/* Base canvas */}
      <div className="absolute inset-0 bg-[#F4F7FA] dark:bg-[#0B1929] transition-colors duration-300" />

      {/* Subtle top-right teal wash */}
      <div
        className={`absolute -top-36 -right-24 w-[520px] h-[520px] rounded-full opacity-[0.07] dark:opacity-[0.12] blur-3xl ${
          prefersReduced ? '' : 'suraksha-bg-drift-a'
        }`}
        style={{
          background:
            'radial-gradient(circle at 40% 40%, #12A6A0 0%, #087E8B 45%, transparent 75%)',
        }}
      />

      {/* Subtle bottom-left navy/teal wash */}
      <div
        className={`absolute -bottom-44 left-12 w-[560px] h-[560px] rounded-full opacity-[0.05] dark:opacity-[0.10] blur-3xl ${
          prefersReduced ? '' : 'suraksha-bg-drift-b'
        }`}
        style={{
          background:
            'radial-gradient(circle at 60% 60%, #102A43 0%, #087E8B 50%, transparent 78%)',
        }}
      />

      {/* Ultra-minimal coordinate dot texture (non-intrusive) */}
      <div
        className="absolute inset-0 opacity-[0.28] dark:opacity-[0.12]"
        style={{
          backgroundImage:
            'radial-gradient(circle, rgba(16, 42, 67, 0.14) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      />
    </div>
  );
};
