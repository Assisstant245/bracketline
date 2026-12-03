import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';
import { Modal, Button } from '../components/ui';

const ToastCtx = createContext(null);
export const useToast = () => useContext(ToastCtx).toast;
export const useConfirm = () => useContext(ToastCtx).confirm;

const ICONS = { success: CheckCircle2, error: AlertTriangle, info: Info };
const TONES = { success: 'border-neon/40 text-neon-600', error: 'border-live/40 text-live', info: 'border-accent/40 text-accent' };

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [dialog, setDialog] = useState(null);
  const id = useRef(0);

  const dismiss = useCallback(i => setToasts(t => t.filter(x => x.id !== i)), []);
  const toast = useCallback((message, type = 'success') => {
    const i = ++id.current;
    setToasts(t => [...t.slice(-3), { id: i, message, type }]);
    setTimeout(() => dismiss(i), type === 'error' ? 6000 : 3500);
  }, [dismiss]);
  toast.error = m => toast(m, 'error');
  toast.info = m => toast(m, 'info');

  /** await confirm({ title, message, confirmLabel, danger }) -> true | false */
  const confirm = useCallback(opts => new Promise(resolve => setDialog({ ...opts, resolve })), []);
  const close = ok => { dialog?.resolve(ok); setDialog(null); };

  const value = useMemo(() => ({ toast, confirm }), [toast, confirm]);
  return (
    <ToastCtx.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-[min(92vw,22rem)] flex-col gap-2" aria-live="polite">
        {toasts.map(t => {
          const Icon = ICONS[t.type];
          return (
            <div key={t.id} role="status" className={`pointer-events-auto flex animate-fade-up items-start gap-3 rounded-xl border bg-white p-3.5 shadow-lg ${TONES[t.type]}`}>
              <Icon className="mt-0.5 h-5 w-5 shrink-0" />
              <p className="flex-1 text-sm font-medium text-ink">{t.message}</p>
              <button onClick={() => dismiss(t.id)} aria-label="Dismiss" className="text-muted hover:text-ink"><X className="h-4 w-4" /></button>
            </div>
          );
        })}
      </div>
      <Modal open={!!dialog} onClose={() => close(false)} title={dialog?.title || 'Are you sure?'} size="sm"
        footer={<>
          <Button variant="secondary" onClick={() => close(false)}>Cancel</Button>
          <Button variant={dialog?.danger ? 'danger' : 'primary'} onClick={() => close(true)}>{dialog?.confirmLabel || 'Confirm'}</Button>
        </>}>
        <p className="text-sm text-muted">{dialog?.message}</p>
      </Modal>
    </ToastCtx.Provider>
  );
}
