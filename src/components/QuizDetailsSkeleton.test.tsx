import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { QuizDetailsSkeleton } from './QuizDetailsSkeleton';

describe('QuizDetailsSkeleton', () => {
  it('renders an accessible, responsive placeholder for challenge details', () => {
    const markup = renderToStaticMarkup(<QuizDetailsSkeleton />);

    expect(markup).toContain('aria-label="Loading challenge details"');
    expect(markup).toContain('aria-busy="true"');
    expect(markup).toContain('role="status"');
    expect(markup).toContain('animate-pulse');
    expect(markup).toContain('lg:grid-cols-[minmax(0,1fr)_360px]');
    expect(markup).not.toContain('Browse challenges');
    expect(markup).not.toContain('Reload catalogue');
  });
});
