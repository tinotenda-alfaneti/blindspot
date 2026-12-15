import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * A small yes/no dialog. Rendered through a portal: cards keep a transform from their entrance
 * animation, which would otherwise confine a fixed-position overlay to the card.
 */
export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  busy = false,
  onConfirm,
  onCancel,
}: {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCancel();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onCancel]);
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="modal modal-small" role="alertdialog" aria-label={title}>
        <div className="card">
          <h2>{title}</h2>
          {children}
          <div className="row">
            <button className="button" onClick={onConfirm} disabled={busy} autoFocus>
              {confirmLabel}
            </button>
            <button className="button secondary" onClick={onCancel} disabled={busy}>
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
