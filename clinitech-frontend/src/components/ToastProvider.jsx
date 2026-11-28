// src/components/ToastProvider.jsx
import { createContext, useCallback, useContext, useState } from 'react';

const ToastContext = createContext(null);

let toastCounter = 0;

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (message, type = 'info', durationMs = 4500) => {
      if (!message) return;
      const id = ++toastCounter;
      setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
      if (durationMs > 0) {
        window.setTimeout(() => {
          removeToast(id);
        }, durationMs);
      }
    },
    [removeToast]
  );

  const api = {
    show: showToast,
    success: (msg) => showToast(msg, 'success'),
    error: (msg) => showToast(msg, 'error', 6000),
    info: (msg) => showToast(msg, 'info'),
  };

  const styles = {
    success: {
      container: 'bg-white border-emerald-200 text-slate-800',
      iconBg: 'bg-emerald-50 text-emerald-600',
      icon: 'check_circle',
    },
    error: {
      container: 'bg-white border-rose-200 text-slate-800',
      iconBg: 'bg-rose-50 text-rose-600',
      icon: 'error',
    },
    info: {
      container: 'bg-white border-sky-200 text-slate-800',
      iconBg: 'bg-sky-50 text-[#006591]',
      icon: 'info',
    },
  };

  return (
    <ToastContext.Provider value={api}>
      {children}

      <div
        aria-live="polite"
        aria-atomic="false"
        className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2.5 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
      >
        {toasts.map((toast) => {
          const style = styles[toast.type] || styles.info;
          return (
            <div
              key={toast.id}
              role="status"
              className={`pointer-events-auto rounded-2xl border shadow-lg p-3 flex items-start gap-2.5 animate-in fade-in ${style.container}`}
            >
              <span
                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${style.iconBg}`}
                aria-hidden="true"
              >
                <span className="material-symbols-outlined text-[18px]">{style.icon}</span>
              </span>
              <p className="text-xs font-semibold leading-snug flex-1 pt-1">{toast.message}</p>
              <button
                type="button"
                onClick={() => removeToast(toast.id)}
                aria-label="Cerrar notificación"
                className="text-slate-400 hover:text-slate-700 p-1 rounded-md transition-colors shrink-0 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return { show: () => {}, success: () => {}, error: () => {}, info: () => {} };
  }
  return ctx;
}
