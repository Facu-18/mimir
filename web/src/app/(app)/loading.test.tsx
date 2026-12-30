import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PAGE_LOADER_DELAY_MS } from '@/shared/ui/page-loader/PageLoader';
import Loading from './loading';

describe('(app) loading boundary', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the page loader while a route is on its way', () => {
    vi.useFakeTimers();
    render(<Loading />);

    act(() => {
      vi.advanceTimersByTime(PAGE_LOADER_DELAY_MS);
    });

    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
  });
});
