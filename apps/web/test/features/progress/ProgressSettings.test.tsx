import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import type { AnalyticsOverview, Settings } from '@blindspot/api-contracts';
import { renderPage, serveApi } from '../../helpers';
import { ProgressSettings } from '../../../src/features/progress/ProgressSettings';

afterEach(() => vi.unstubAllGlobals());

const settings: Settings = {
  lichessUsername: 'th3atarist',
  chesscomUsername: 'theAtarist263',
  analyseSynced: false,
  timeClasses: ['rapid', 'classical'],
  newPerDay: 10,
};
const o = {
  games: { total: 124, analysed: 93, pendingAnalyses: 0 },
  scope: { timeClasses: ['rapid', 'classical'], excludedGames: 31 },
} as unknown as AnalyticsOverview;

describe('ProgressSettings', () => {
  it('opens from the cog, shows the scope and saves a ticked time class', async () => {
    const fetch = serveApi({
      '/settings': (_url: string, init?: RequestInit) =>
        init?.method === 'PUT' ? JSON.parse(String(init.body)) : settings,
    });
    renderPage(<ProgressSettings o={o} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Progress settings' }));
    const blitz = await screen.findByRole('checkbox', { name: /Blitz/ });
    expect((blitz as HTMLInputElement).checked).toBe(false);
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: /Rapid/ }).checked).toBe(true);
    expect(screen.getByText(/31 left out, 31 not analysed yet/)).toBeTruthy();
    fireEvent.click(blitz);
    await vi.waitFor(() => {
      const put = fetch.mock.calls.find((c) => c[1]?.method === 'PUT');
      expect(JSON.parse(String((put![1] as RequestInit).body)).timeClasses).toEqual([
        'rapid',
        'classical',
        'blitz',
      ]);
    });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
