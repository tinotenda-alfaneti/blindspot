import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { LinePlayerProvider, PlayLineButton } from '../../src/components/LinePlayer';

vi.mock('../../src/components/Board', () => ({
  Board: ({ fen }: { fen: string }) => <div data-testid="lp-board">{fen}</div>,
}));

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

afterEach(() => vi.useRealTimers());

function setup() {
  const pageKeys = vi.fn();
  window.addEventListener('keydown', pageKeys);
  render(
    <LinePlayerProvider>
      <PlayLineButton line={{ fen: START, san: ['e4', 'e5', 'Nf3'], title: 'Test line' }} />
    </LinePlayerProvider>,
  );
  return pageKeys;
}

describe('LinePlayer', () => {
  it('steps through a line move by move and keeps arrow keys from the page', () => {
    const pageKeys = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Play: e4 e5 Nf3' }));
    expect(screen.getByRole('dialog', { name: 'Test line' })).toBeTruthy();
    expect(screen.getByTestId('lp-board').textContent).toBe(START);

    fireEvent.click(screen.getByRole('button', { name: 'Line forward' }));
    expect(screen.getByTestId('lp-board').textContent).toBe(AFTER_E4);
    expect(screen.getByRole('button', { name: 'e4' }).className).toContain('active');

    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(screen.getByTestId('lp-board').textContent).toBe(START);
    expect(pageKeys).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Nf3' }));
    expect(screen.getByTestId('lp-board').textContent).toContain('5N2');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('plays the line on its own when opened', () => {
    vi.useFakeTimers();
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Play: e4 e5 Nf3' }));
    act(() => {
      vi.advanceTimersByTime(700);
    });
    expect(screen.getByTestId('lp-board').textContent).toBe(AFTER_E4);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByTestId('lp-board').textContent).toContain('5N2');
    expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy();
  });
});
