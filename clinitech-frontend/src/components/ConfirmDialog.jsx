// src/components/ConfirmDialog.jsx
import Modal from './Modal';

export default function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  subtitle,
  message,
  warningNote,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  variant = 'danger',
  loading = false,
}) {
  const variantConfig = {
    danger: {
      icon: 'warning',
      iconTone: 'danger',
      confirmClass: 'bg-rose-600 hover:bg-rose-700 text-white',
    },
    warning: {
      icon: 'help',
      iconTone: 'warning',
      confirmClass: 'bg-amber-600 hover:bg-amber-700 text-white',
    },
    primary: {
      icon: 'check_circle',
      iconTone: 'primary',
      confirmClass: 'bg-[#006591] hover:bg-[#004d70] text-white',
    },
  };

  const config = variantConfig[variant] || variantConfig.danger;

  return (
    <Modal
      open={open}
      onClose={loading ? undefined : onClose}
      title={title}
      subtitle={subtitle}
      icon={config.icon}
      iconTone={config.iconTone}
      size="sm"
      titleId="confirm-dialog-title"
    >
      <div className="space-y-4">
        <p className="text-xs text-slate-600 leading-relaxed">{message}</p>

        {warningNote && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2">
            <span className="material-symbols-outlined text-rose-600 text-[16px] shrink-0 mt-0.5" aria-hidden="true">
              info
            </span>
            <p className="text-[11px] text-rose-800 leading-snug font-medium">{warningNote}</p>
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            className="px-4 py-2 border border-slate-300 text-slate-700 hover:bg-slate-100 disabled:opacity-50 rounded-xl text-xs font-semibold transition-colors cursor-pointer min-h-[38px]"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all shadow-xs disabled:opacity-50 cursor-pointer min-h-[38px] ${config.confirmClass}`}
          >
            {loading ? 'Procesando...' : confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
