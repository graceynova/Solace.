import React from 'react';

interface PageTransitionProps {
  pageKey: string;
  children: React.ReactNode;
}

export const PageTransition: React.FC<PageTransitionProps> = ({ pageKey, children }) => {
  return (
    <div key={pageKey} className="grace-page-enter">
      {children}
    </div>
  );
};