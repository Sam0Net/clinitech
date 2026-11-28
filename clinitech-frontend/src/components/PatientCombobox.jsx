// src/components/PatientCombobox.jsx
import { useEffect, useMemo, useRef, useState } from 'react';

export default function PatientCombobox({
  id = 'select-paciente-cita',
  pacientes = [],
  value,
  onChange,
  required = false,
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  const selectedPatient = useMemo(
    () => pacientes.find((p) => String(p.id) === String(value)) || null,
    [pacientes, value]
  );

  const filteredPatients = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return pacientes.slice(0, 30);
    return pacientes
      .filter((p) => {
        const fullName = `${p.nombres || ''} ${p.apellidos || ''}`.toLowerCase();
        const dni = String(p.dni || '').toLowerCase();
        return fullName.includes(q) || dni.includes(q);
      })
      .slice(0, 30);
  }, [pacientes, query]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSelect = (patient) => {
    onChange(String(patient.id));
    setQuery('');
    setOpen(false);
  };

  const handleClear = () => {
    onChange('');
    setQuery('');
    setOpen(true);
  };

  return (
    <div ref={containerRef} className="relative">
      {selectedPatient ? (
        <div className="w-full px-3 py-2 border border-[#006591]/50 bg-sky-50/50 rounded-xl flex items-center justify-between gap-2 min-h-[42px]">
          <div className="min-w-0 flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-[#006591] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
              {(selectedPatient.nombres || 'P').charAt(0)}
              {(selectedPatient.apellidos || '').charAt(0)}
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 truncate">
                {selectedPatient.nombres} {selectedPatient.apellidos}
              </p>
              <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                DNI: {selectedPatient.dni}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClear}
            aria-label="Cambiar paciente seleccionado"
            className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-white transition-colors shrink-0 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>
      ) : (
        <div className="relative">
          <span
            className="material-symbols-outlined text-slate-400 text-[18px] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          >
            person_search
          </span>
          <input
            id={id}
            type="text"
            role="combobox"
            aria-expanded={open}
            aria-controls={`${id}-listbox`}
            aria-autocomplete="list"
            required={required && !value}
            value={query}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setOpen(false);
            }}
            placeholder="Buscar paciente por nombre o DNI..."
            className="w-full pl-9 pr-3 py-2.5 border border-slate-300 rounded-xl text-sm bg-white text-slate-900 placeholder:text-slate-400 focus:border-[#006591] focus:ring-2 focus:ring-[#006591]/20 outline-none"
          />
        </div>
      )}

      {open && !selectedPatient && (
        <ul
          id={`${id}-listbox`}
          role="listbox"
          className="absolute z-30 mt-1.5 w-full bg-white border border-slate-200 rounded-xl shadow-xl max-h-56 overflow-y-auto py-1 divide-y divide-slate-100"
        >
          {filteredPatients.length === 0 ? (
            <li className="px-3.5 py-3 text-xs text-slate-500 text-center">
              No se encontraron pacientes que coincidan con &ldquo;{query}&rdquo;.
            </li>
          ) : (
            filteredPatients.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={String(p.id) === String(value)}
                  onClick={() => handleSelect(p)}
                  className="w-full px-3.5 py-2.5 text-left hover:bg-sky-50 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="text-xs font-bold text-slate-800 truncate">
                    {p.nombres} {p.apellidos}
                  </span>
                  <span className="text-[11px] font-mono text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md shrink-0 tabular-nums">
                    {p.dni}
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
