import { useState, type ChangeEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ImportResponse } from '@blindspot/api-contracts';
import { Icon } from '../../components/Icon';
import { api } from '../../lib/api';
import { AnalyseNew } from './AnalyseNew';

const MAX_BYTES = 1_000_000;

/** Paste or choose PGN. Shown in a dialog from Load games; `onClose` adds a Close button. */
export function ImportPanel({ onClose }: { onClose?: () => void } = {}) {
  const [pgn, setPgn] = useState('');
  const [fileError, setFileError] = useState<string | null>(null);
  const qc = useQueryClient();
  const mutation = useMutation({
    mutationFn: api.importPgn,
    onSuccess: (res) => {
      if (res.imported > 0) setPgn('');
      void qc.invalidateQueries({ queryKey: ['games'] });
    },
  });

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_BYTES) {
      setFileError('File is larger than 1 MB. Split it into smaller files.');
      return;
    }
    setFileError(null);
    setPgn(await file.text());
  }

  return (
    <div className="card">
      <div className="card-head">
        <h2>Paste PGN</h2>
        {onClose && (
          <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
            <Icon name="close" />
          </button>
        )}
      </div>
      <p className="muted">
        Paste PGN from Lichess or Chess.com, or choose a .pgn file. Several games at once are fine.
      </p>
      <textarea
        aria-label="PGN"
        rows={10}
        autoFocus
        value={pgn}
        onChange={(e) => setPgn(e.target.value)}
        placeholder={'[Event "Rated rapid game"]\n...\n\n1. e4 e5 2. Nf3 ...'}
      />
      <div className="row">
        <label className="button secondary">
          Choose file
          <input type="file" accept=".pgn,text/plain" hidden onChange={onFile} />
        </label>
        <button
          className="button"
          disabled={!pgn.trim() || mutation.isPending}
          onClick={() => mutation.mutate(pgn)}
        >
          {mutation.isPending ? 'Importing…' : 'Import'}
        </button>
      </div>
      {fileError && <p className="error">{fileError}</p>}
      {mutation.isError && <p className="error">{mutation.error.message}</p>}
      {mutation.data && <ImportSummary res={mutation.data} />}
    </div>
  );
}

export function ImportSummary({ res }: { res: ImportResponse }) {
  const failed = res.results.filter((r) => r.status === 'failed');
  const annotated = res.results.filter((r) => r.status === 'annotated').length;
  return (
    <div className="import-summary" role="status">
      <p>
        {res.imported} imported · {res.duplicates} already imported · {res.failed} failed
        <AnalyseNew ids={res.toAnalyse ?? []} />
      </p>
      {annotated > 0 && (
        <p>
          Your notes were added to {annotated} game{annotated === 1 ? '' : 's'} you already had.
          They show up when you review those games yourself.
        </p>
      )}
      {failed.length > 0 && (
        <ul className="error-list">
          {failed.map((r) => (
            <li key={r.index}>
              {r.label}: {r.error}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
