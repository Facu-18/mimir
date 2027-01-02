import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MotionConfig } from 'motion/react';
import { describe, expect, it, vi } from 'vitest';
import { AskMimirPopover } from './AskMimirPopover';
import type { InstructResult } from './instruct';

const noChange: InstructResult = { kind: 'message', tone: 'info', message: 'Nothing to change.' };

function renderPopover(onSubmit = vi.fn(async () => noChange), onClose = vi.fn()) {
  render(
    <MotionConfig reducedMotion="always">
      <AskMimirPopover selection="Enviar el informe a María" onSubmit={onSubmit} onClose={onClose} />
    </MotionConfig>,
  );
  return { onSubmit, onClose, dialog: screen.getByRole('dialog', { name: 'Ask Mimir' }) };
}

describe('AskMimirPopover', () => {
  it('shows the Mimir logo as the sender avatar of a labeled dialog', () => {
    const { dialog } = renderPopover();

    expect(within(dialog).getByRole('img', { name: 'Mimir' })).toBeInTheDocument();
  });

  it('quotes the selected text', () => {
    const { dialog } = renderPopover();

    expect(within(dialog).getByText('Enviar el informe a María')).toBeInTheDocument();
  });

  it('leaves the focus where it was when it opens, so the note keeps its selection', () => {
    const { dialog } = renderPopover();

    expect(within(dialog).getByRole('textbox', { name: 'Instruction for Mimir' })).not.toHaveFocus();
  });

  it('focuses the instruction field when it is clicked', async () => {
    const { dialog } = renderPopover();
    const input = within(dialog).getByRole('textbox', { name: 'Instruction for Mimir' });

    await userEvent.click(input);

    expect(input).toHaveFocus();
  });

  it('sends the trimmed instruction and shows the result', async () => {
    const { dialog, onSubmit } = renderPopover();

    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Instruction for Mimir' }), '  Ponele fecha  ');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Send instruction' }));

    expect(onSubmit).toHaveBeenCalledWith('Ponele fecha');
    expect(await within(dialog).findByText('Nothing to change.')).toBeInTheDocument();
  });

  it('closes with Escape', async () => {
    const { onClose } = renderPopover();

    await userEvent.keyboard('{Escape}');

    expect(onClose).toHaveBeenCalled();
  });

  it('closes with Done after a result', async () => {
    const { dialog, onClose } = renderPopover();

    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Instruction for Mimir' }), 'Ponele fecha{Enter}');
    await userEvent.click(await within(dialog).findByRole('button', { name: 'Done' }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });
});
