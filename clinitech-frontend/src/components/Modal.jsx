// src/components/Modal.jsx
import { useEffect } from 'react';
import { createPortal } from 'react-dom';

const MAX_WIDTH_CLASSES = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-xl',
};

export default function Modal({
  open,
  onClose,
  title,
  subtitle,
  icon,
  iconTone = 'primary',
  size = 'md',
  titleId = 'clinitech-modal-title',
  children,
}) {
  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose?.();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const iconToneClasses = {
    primary: 'bg-gradient-to-tr from-[#006591] to-[#0284c7] text-white',
    warning: 'bg-amber-100 text-amber-700',
    danger: 'bg-rose-100 text-rose-600',
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-sm animate-modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose?.();
        }
      }}
    >
      <div
        className={`bg-white w-full ${MAX_WIDTH_CLASSES[size] || MAX_WIDTH_CLASSES.md} rounded-2xl shadow-2xl border border-slate-200 overflow-hidden animate-modal-panel max-h-[90vh] flex flex-col`}
      >
        <div className="px-6 py-4 border-b border-slate-100 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            {icon && (
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-2xs ${
                  iconToneClasses[iconTone] || iconToneClasses.primary
                }`}
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  {icon}
                </span>
              </div>
            )}
            <div className="min-w-0">
              <h2 id={titleId} className="text-base font-extrabold text-slate-900 leading-snug">
                {title}
              </h2>
              {subtitle && <p className="text-xs text-slate-500 mt-0.5 leading-snug">{subtitle}</p>}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors shrink-0 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        <div className="p-6 overflow-y-auto">{children}</div>
      </div>
    </div>,
    document.body
  );
}
