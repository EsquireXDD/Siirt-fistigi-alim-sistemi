import { AlertCircle, CheckCircle2, Info, AlertTriangle, X } from 'lucide-react';
import { useApp } from '../../store/AppContext';

export function ToastContainer() {
  const { toasts, dismissToast } = useApp();

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2.5 max-w-sm w-full pointer-events-none no-print">
      {toasts.map((t) => {
        const styles =
          t.kind === 'success'
            ? 'border-emerald-500/30 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100'
            : t.kind === 'error'
              ? 'border-rose-500/40 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100'
              : t.kind === 'warning'
                ? 'border-amber-500/40 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100'
                : 'border-sky-500/30 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100';

        const Icon =
          t.kind === 'success'
            ? CheckCircle2
            : t.kind === 'error'
              ? AlertCircle
              : t.kind === 'warning'
                ? AlertTriangle
                : Info;

        const iconColor =
          t.kind === 'success'
            ? 'text-emerald-500'
            : t.kind === 'error'
              ? 'text-rose-500'
              : t.kind === 'warning'
                ? 'text-amber-500'
                : 'text-sky-500';

        return (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-3 p-3.5 rounded-xl border shadow-lg backdrop-blur-md transition-all animate-in fade-in slide-in-from-bottom-2 ${styles}`}
          >
            <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${iconColor}`} />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold leading-tight">{t.title}</p>
              {t.description && (
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  {t.description}
                </p>
              )}
            </div>
            <button
              onClick={() => dismissToast(t.id)}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Bildirimi kapat"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
