'use client';
import { AlertDialog } from 'radix-ui';

/* A decision the user must make.  Focus is trapped and starts on the safe choice. */
export default function Confirm({ request, onSettle }) {
  const r = request || {};
  return (
    <AlertDialog.Root open={!!request} onOpenChange={(open) => { if (!open) onSettle(false); }}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="k-overlay" />
        <AlertDialog.Content className="k-dialog" id="confirm-dialog">
          <AlertDialog.Title className="k-dialog-title">{r.title}</AlertDialog.Title>
          <AlertDialog.Description className="k-dialog-body">{r.body}</AlertDialog.Description>
          {r.line && <p className="k-dialog-line"><span>{r.line[0]}</span><strong>{r.line[1]}</strong></p>}
          <div className="k-dialog-actions">
            <AlertDialog.Cancel className="v3-btn v3-btn-outline" id="confirm-cancel">{r.cancel || 'Cancel'}</AlertDialog.Cancel>
            <button type="button" id="confirm-accept" className={'v3-btn ' + (r.danger ? 'v3-btn-danger' : 'v3-btn-primary')} onClick={() => onSettle(true)}>{r.accept || 'Continue'}</button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
