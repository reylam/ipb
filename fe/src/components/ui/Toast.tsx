import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';

export type ToastVariant = 'success' | 'info' | 'warning' | 'error';

export interface ToastInput {
  title: string;
  description?: string;
  variant?: ToastVariant;
  actionLabel?: string;
  actionTo?: string;
  durationMs?: number;
}

interface ToastRecord extends ToastInput {
  id: string;
  variant: ToastVariant;
}

interface ToastContextValue {
  pushToast: (toast: ToastInput) => void;
  dismissToast: (id: string) => void;
}

const VARIANT_META: Record<ToastVariant, { label: string; text: string; bar: string }> = {
  success: { label: 'Berhasil', text: 'text-n-success', bar: 'bg-n-success-bar' },
  info: { label: 'Info', text: 'text-n-royal', bar: 'bg-n-royal' },
  warning: { label: 'Peringatan', text: 'text-n-warn', bar: 'bg-n-warn' },
  error: { label: 'Error', text: 'text-n-danger', bar: 'bg-[#B73228]' },
};

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastRecord[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback((input: ToastInput) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const record: ToastRecord = {
      ...input,
      id,
      variant: input.variant ?? 'info',
    };
    setToasts((prev) => [...prev.slice(-3), record]);
    const duration = input.durationMs ?? 5200;
    if (duration > 0) {
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, duration);
    }
  }, []);

  const value = useMemo(
    () => ({ pushToast, dismissToast }),
    [pushToast, dismissToast]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-5 right-5 z-[70] flex w-[calc(100vw-2.5rem)] max-w-[420px] flex-col gap-3"
      >
        {toasts.map((toast) => {
          const meta = VARIANT_META[toast.variant];
          return (
            <div
              key={toast.id}
              role={toast.variant === 'error' ? 'alert' : 'status'}
              className="animate-toast pointer-events-auto flex gap-[23px] rounded-card border border-n-line bg-white px-5 py-[25px] shadow-[0_16px_40px_-18px_rgba(16,29,57,0.35)]"
            >
              <span className={cn('w-1.5 shrink-0 rounded-[3px]', meta.bar)} aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-3">
                  <p className={cn('text-[18px] font-bold leading-[22px]', meta.text)}>{meta.label}</p>
                  <button
                    type="button"
                    onClick={() => dismissToast(toast.id)}
                    className="shrink-0 pt-0.5 text-[13px] font-bold leading-4 text-n-muted transition-colors hover:text-n-navy"
                  >
                    Tutup notifikasi
                  </button>
                </div>
                <p className="mt-[19px] text-[15px] font-bold leading-[18px] text-n-navy">{toast.title}</p>
                {toast.description && (
                  <p className="mt-1.5 text-[13px] leading-[18px] text-n-muted">{toast.description}</p>
                )}
                {toast.actionLabel && toast.actionTo && (
                  <Link
                    to={toast.actionTo}
                    onClick={() => dismissToast(toast.id)}
                    className="n-link mt-2"
                  >
                    {toast.actionLabel} <span aria-hidden="true">↗</span>
                  </Link>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast harus digunakan di dalam ToastProvider.');
  return ctx;
}
