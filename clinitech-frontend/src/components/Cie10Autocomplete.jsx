import { useEffect, useId, useRef, useState } from 'react';
import { api } from '../api';

export default function Cie10Autocomplete({
  id,
  value,
  onChange,
  required = false,
  placeholder = 'Escribe un codigo CIE-10 (ej. J02) o diagnostico (ej. Faringitis)...',
}) {
  const listboxId = useId();
  const containerRef = useRef(null);
  const requestSeqRef = useRef(0);

  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const [activeIndex, setActiveIndex] = useState(-1);

  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => {
    if (!open) return;

    const query = String(value || '').trim();
    const seq = ++requestSeqRef.current;

    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const data = await api(`/api/consultas/cie10?q=${encodeURIComponent(query)}&limit=8`);
        if (seq === requestSeqRef.current) {
          setSuggestions(Array.isArray(data) ? data : []);
          setActiveIndex(-1);
        }
      } catch {
        if (seq === requestSeqRef.current) {
          setSuggestions([]);
        }
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
        }
      }
    }, 150);

    return () => window.clearTimeout(timer);
  }, [value, open]);

  const selectSuggestion = (item) => {
    onChange(`${item.codigo} - ${item.descripcion}`);
    setOpen(false);
    setActiveIndex(-1);
  };

  const handleKeyDown = (event) => {
    if (!open || suggestions.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (event.key === 'Enter' && activeIndex >= 0) {
      event.preventDefault();
      selectSuggestion(suggestions[activeIndex]);
    } else if (event.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <input
          id={id}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-activedescendant={activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined}
          required={required}
          autoComplete="off"
          placeholder={placeholder}
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          className="w-full px-3.5 py-2.5 pr-24 border border-slate-300 rounded-xl text-sm bg-white text-slate-900 focus:border-[#006591] focus:ring-2 focus:ring-[#006591]/20 outline-none"
        />

        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-[10px] font-bold text-[#006591]">
          CIE-10
        </span>
      </div>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          aria-label="Sugerencias de diagnostico CIE-10"
          className="absolute z-30 mt-1.5 w-full bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden"
        >
          {loading ? (
            <div className="px-3.5 py-3 text-xs text-slate-500 flex items-center gap-2">
              <span className="material-symbols-outlined text-[16px] animate-spin text-[#006591]">
                progress_activity
              </span>
              Buscando coincidencias en Trie CIE-10...
            </div>
          ) : suggestions.length === 0 ? (
            <div className="px-3.5 py-3 text-xs text-slate-500">
              Sin coincidencias en el catalogo CIE-10. Puedes continuar escribiendo un diagnostico libre.
            </div>
          ) : (
            <ul className="max-h-60 overflow-y-auto divide-y divide-slate-100">
              {suggestions.map((item, idx) => {
                const isActive = idx === activeIndex;
                return (
                  <li
                    key={item.codigo}
                    id={`${listboxId}-opt-${idx}`}
                    role="option"
                    aria-selected={isActive}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      selectSuggestion(item);
                    }}
                    onMouseEnter={() => setActiveIndex(idx)}
                    className={`px-3.5 py-2.5 cursor-pointer flex items-center justify-between gap-3 transition-colors ${
                      isActive ? 'bg-sky-50 text-slate-900' : 'hover:bg-slate-50 text-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono text-[11px] font-extrabold px-2 py-0.5 rounded-md bg-[#e0f2fe] text-[#006591] shrink-0">
                        {item.codigo}
                      </span>
                      <span className="text-xs font-medium truncate">{item.descripcion}</span>
                    </div>
                    <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full shrink-0">
                      {item.categoria}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="px-3.5 py-1.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-500">
            <span>Autocompletado por prefijo (Arbol Trie)</span>
            <span className="font-mono">↑ ↓ Enter</span>
          </div>
        </div>
      )}
    </div>
  );
}
