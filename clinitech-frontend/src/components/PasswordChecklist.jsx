// src/components/PasswordChecklist.jsx
import { getPasswordChecks } from '../utils/validation';

export default function PasswordChecklist({ id, password = '' }) {
  const checks = getPasswordChecks(password);
  const rules = [
    { key: 'length', label: 'Mín. 8 caracteres', ok: checks.length },
    { key: 'upper', label: '1 mayúscula', ok: checks.upper },
    { key: 'lower', label: '1 minúscula', ok: checks.lower },
    { key: 'number', label: '1 número', ok: checks.number },
  ];

  return (
    <div id={id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-medium mt-1">
      {rules.map((rule) => (
        <span
          key={rule.key}
          className={`inline-flex items-center gap-0.5 transition-colors ${
            rule.ok ? 'text-emerald-600 font-semibold' : 'text-slate-400'
          }`}
        >
          <span className="material-symbols-outlined text-[12px]" aria-hidden="true">
            {rule.ok ? 'check_circle' : 'radio_button_unchecked'}
          </span>
          {rule.label}
        </span>
      ))}
    </div>
  );
}
