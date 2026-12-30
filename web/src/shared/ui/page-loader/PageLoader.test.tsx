import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PAGE_LOADER_DELAY_MS, PageLoader } from './PageLoader';

describe('PageLoader', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('stays hidden during a short wait, so fast loads do not flash a loader', () => {
    render(<PageLoader />);

    act(() => {
      vi.advanceTimersByTime(PAGE_LOADER_DELAY_MS - 1);
    });

    expect(screen.queryByRole('status')).toBeNull();
  });

  it('announces loading once the wait passes the delay', () => {
    render(<PageLoader />);

    act(() => {
      vi.advanceTimersByTime(PAGE_LOADER_DELAY_MS);
    });

    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
  });
});
