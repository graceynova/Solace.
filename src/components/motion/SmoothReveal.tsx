import React from 'react';

interface SmoothRevealProps {
  children: React.ReactNode;
  delayMs?: number;
  immediate?: boolean;
  className?: string;
}

export const SmoothReveal: React.FC<SmoothRevealProps> = ({
  children,
  delayMs = 0,
  className = '',
}) => {
  return (
    <div
      style={{ animationDelay: `${delayMs}ms` }}
      className={`grace-reveal-enter ${className}`}
    >
      {children}
    </div>
  );
};