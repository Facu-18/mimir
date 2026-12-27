import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { TaskRow } from './TaskRow';

describe('TaskRow', () => {
  it('shows the title, note, date, and the Mimir source for AI tasks', () => {
    render(<TaskRow title="Implementar viaje express con QR" note="Desarrollar la funcionalidad." date="Tomorrow" status="PENDING" fromAi />);

    expect(screen.getByText('Implementar viaje express con QR')).toBeInTheDocument();
    expect(screen.getByText('Desarrollar la funcionalidad.')).toBeInTheDocument();
    expect(screen.getByText('Tomorrow')).toBeInTheDocument();
    expect(screen.getByText('Mimir')).toBeInTheDocument();
  });

  it('hides the note, date, and source when they are absent or manual', () => {
    render(<TaskRow title="Manual task" status="PENDING" />);

    expect(screen.queryByText('Mimir')).not.toBeInTheDocument();
    expect(screen.queryByTestId('task-row-date')).not.toBeInTheDocument();
    expect(screen.queryByTestId('task-row-note')).not.toBeInTheDocument();
  });

  it.each([
    ['PENDING', 'todo', false],
    ['IN_PROGRESS', 'progress', false],
    ['COMPLETED', 'done', true],
  ] as const)('renders the %s status circle', (status, circle, pressed) => {
    render(<TaskRow title="Task" status={status} onToggleComplete={() => undefined} />);

    const toggle = screen.getByRole('button', { name: pressed ? 'Mark “Task” as not completed' : 'Mark “Task” as completed' });
    expect(toggle).toHaveAttribute('aria-pressed', String(pressed));
    expect(toggle).toHaveAttribute('data-status', circle);
  });

  it('marks the linked state and dims the row', () => {
    const { container, rerender } = render(<TaskRow title="Task" status="PENDING" state="linked" />);
    expect(container.firstChild).toHaveAttribute('data-state', 'linked');

    rerender(<TaskRow title="Task" status="PENDING" dimmed />);
    expect(container.firstChild).toHaveAttribute('data-dimmed', 'true');
  });

  it('calls onToggleComplete when the circle is clicked', async () => {
    const onToggle = vi.fn();
    render(<TaskRow title="Task" status="PENDING" onToggleComplete={onToggle} />);

    await userEvent.click(screen.getByRole('button', { name: 'Mark “Task” as completed' }));

    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('renders the circle as decoration when the row is read-only', () => {
    render(<TaskRow title="Task" status="PENDING" />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('lays out the list variant with the note, the date, and a check that toggles completion', async () => {
    const user = userEvent.setup();
    const onToggle = vi.fn();
    render(<TaskRow variant="list" title="Task" note="Express QR trip" date="Today, 16:00" status="COMPLETED" fromAi onToggleComplete={onToggle} />);

    expect(screen.getByTestId('task-row-note')).toHaveTextContent('Express QR trip');
    expect(screen.getByTestId('task-row-date')).toHaveTextContent('Today, 16:00');
    expect(screen.getByText('Created by Mimir')).toBeInTheDocument();
    const toggle = screen.getByRole('button', { name: 'Mark “Task” as not completed' });
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await user.click(toggle);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });
});
