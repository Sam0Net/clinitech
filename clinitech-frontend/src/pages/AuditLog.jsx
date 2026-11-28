// src/pages/AuditLog.jsx
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import Modal from '../components/Modal';
import ProfileAvatar from '../components/ProfileAvatar';
import { KpiSkeletonGrid, TableSkeletonRows } from '../components/Skeleton';
import { useToast } from '../components/ToastProvider';
import { getDaysAgoLocalIsoDate, getLocalIsoDate } from '../utils/dates';

const MODULOS = [
  { value: '', label: 'Todos los módulos' },
  { value: 'AUTH', label: 'Autenticación' },
  { value: 'USUARIOS', label: 'Usuarios' },
  { value: 'CITAS', label: 'Citas' },
  { value: 'CONSULTAS', label: 'Consultas' },
  { value: 'PACIENTES', label: 'Pacientes' },
  { value: 'MEDICOS', label: 'Médicos' },
  { value: 'ESPECIALIDADES', label: 'Especialidades' },
];

const MODULE_STYLES = {
  AUTH: { label: 'Autenticación', badge: 'bg-sky-50 text-[#006591] border-sky-200' },
  USUARIOS: { label: 'Usuarios', badge: 'bg-slate-100 text-slate-700 border-slate-200' },
  CITAS: { label: 'Citas', badge: 'bg-cyan-50 text-cyan-800 border-cyan-200' },
  CONSULTAS: { label: 'Consultas', badge: 'bg-teal-50 text-teal-800 border-teal-200' },
  PACIENTES: { label: 'Pacientes', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  MEDICOS: { label: 'Médicos', badge: 'bg-amber-50 text-amber-800 border-amber-200' },
  ESPECIALIDADES: { label: 'Especialidades', badge: 'bg-slate-100 text-slate-700 border-slate-300' },
};

const ROLE_LABELS = {
  ADMIN: 'Admin',
  MEDICO: 'Médico',
  RECEPCIONISTA: 'Recepción',
  PACIENTE: 'Paciente',
  ANONIMO: 'Anónimo',
  SISTEMA: 'Sistema',
};

function formatDateTime(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date);
}

function formatActionLabel(accion) {
  if (!accion) return '—';
  return accion
    .toLowerCase()
    .split('_')
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
    .join(' ');
}

export default function AuditLog() {
  const toast = useToast();

  // Modo de consulta: 'db' (histórico paginado en PostgreSQL) o 'memory' (Lista Doblemente Enlazada O(k))
  const [sourceMode, setSourceMode] = useState('db');

  // Filtros
  const [desde, setDesde] = useState(() => getDaysAgoLocalIsoDate(29));
  const [hasta, setHasta] = useState(() => getLocalIsoDate());
  const [modulo, setModulo] = useState('');
  const [resultado, setResultado] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [page, setPage] = useState(0);
  const pageSize = 20;

  // Datos
  const [summary, setSummary] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [eventsPage, setEventsPage] = useState({
    content: [],
    page: 0,
    size: pageSize,
    totalElements: 0,
    totalPages: 0,
  });
  const [memoryEvents, setMemoryEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [selectedEvent, setSelectedEvent] = useState(null);

  const buildFilterParams = useCallback(
    (includePagination = false) => {
      const params = new URLSearchParams();
      if (modulo) params.set('modulo', modulo);
      if (resultado) params.set('resultado', resultado);
      if (desde) params.set('desde', desde);
      if (hasta) params.set('hasta', hasta);
      if (appliedQuery.trim()) params.set('q', appliedQuery.trim());
      if (includePagination) {
        params.set('page', String(page));
        params.set('size', String(pageSize));
      }
      return params;
    },
    [modulo, resultado, desde, hasta, appliedQuery, page]
  );

  const loadSummary = useCallback(async () => {
    setSummaryLoading(true);
    try {
      const params = new URLSearchParams();
      if (desde) params.set('desde', desde);
      if (hasta) params.set('hasta', hasta);
      const data = await api(`/api/auditoria/resumen?${params.toString()}`);
      setSummary(data);
    } catch (err) {
      setError(err.message || 'No se pudo cargar el resumen de auditoría.');
    } finally {
      setSummaryLoading(false);
    }
  }, [desde, hasta]);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (sourceMode === 'memory') {
        const params = new URLSearchParams({ limite: '100' });
        if (modulo) params.set('modulo', modulo);
        if (resultado) params.set('resultado', resultado);
        const list = await api(`/api/auditoria/recientes?${params.toString()}`);
        setMemoryEvents(Array.isArray(list) ? list : []);
      } else {
        const params = buildFilterParams(true);
        const data = await api(`/api/auditoria?${params.toString()}`);
        setEventsPage(
          data || { content: [], page: 0, size: pageSize, totalElements: 0, totalPages: 0 }
        );
      }
    } catch (err) {
      setError(err.message || 'No se pudieron cargar los registros de auditoría.');
    } finally {
      setLoading(false);
    }
  }, [sourceMode, modulo, resultado, buildFilterParams]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  const displayedEvents = useMemo(() => {
    if (sourceMode === 'db') {
      return eventsPage.content || [];
    }
    const q = appliedQuery.trim().toLowerCase();
    if (!q) return memoryEvents;
    return memoryEvents.filter((ev) => {
      const haystack = [
        ev.usuarioUsername,
        ev.usuarioRol,
        ev.accion,
        ev.entidad,
        ev.entidadId,
        ev.detalle,
        ev.ipOrigen,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [sourceMode, eventsPage.content, memoryEvents, appliedQuery]);

  const handleApplySearch = (e) => {
    e.preventDefault();
    setPage(0);
    setAppliedQuery(searchInput);
  };

  const applyDatePreset = (preset) => {
    setPage(0);
    const today = getLocalIsoDate();
    if (preset === 'today') {
      setDesde(today);
      setHasta(today);
    } else if (preset === '7d') {
      setDesde(getDaysAgoLocalIsoDate(6));
      setHasta(today);
    } else if (preset === '30d') {
      setDesde(getDaysAgoLocalIsoDate(29));
      setHasta(today);
    }
  };

  const handleResetFilters = () => {
    setDesde(getDaysAgoLocalIsoDate(29));
    setHasta(getLocalIsoDate());
    setModulo('');
    setResultado('');
    setSearchInput('');
    setAppliedQuery('');
    setPage(0);
  };

  const handleRefresh = () => {
    loadSummary();
    loadEvents();
    toast.info('Bitácora de auditoría actualizada.');
  };

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const token = localStorage.getItem('clinitech_token');
      const params = buildFilterParams(false);
      const response = await fetch(`/api/auditoria/exportar?${params.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!response.ok) {
        throw new Error('No se pudo exportar la bitácora de auditoría.');
      }
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `auditoria-clinitech-${getLocalIsoDate()}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      toast.success('Archivo CSV exportado correctamente.');
    } catch (err) {
      toast.error(err.message || 'Error al exportar el CSV.');
    } finally {
      setExporting(false);
    }
  };

  const successRate =
    summary && summary.totalEventos > 0
      ? Math.round((summary.eventosExito / summary.totalEventos) * 100)
      : 100;

  const hasActiveFilters = Boolean(modulo || resultado || appliedQuery.trim());

  return (
    <div className="space-y-6 pb-8">
      {/* Encabezado */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Bitácora de Auditoría
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-bold shadow-2xs transition-colors cursor-pointer disabled:opacity-60"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              refresh
            </span>
            Actualizar
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={exporting}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#006591] hover:bg-[#005176] text-white text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-60"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              download
            </span>
            {exporting ? 'Exportando...' : 'Exportar CSV'}
          </button>
        </div>
      </div>

      {/* KPIs */}
      {summaryLoading ? (
        <KpiSkeletonGrid count={4} columnsClass="grid-cols-1 sm:grid-cols-2 xl:grid-cols-4" />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Eventos del período
              </span>
              <span className="w-9 h-9 rounded-xl bg-sky-50 text-[#006591] flex items-center justify-center">
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  receipt_long
                </span>
              </span>
            </div>
            <p className="text-3xl font-extrabold text-slate-900 mt-2 tabular-nums">
              {summary?.totalEventos ?? 0}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {summary?.usuariosActivos ?? 0} usuarios con actividad registrada
            </p>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Operaciones exitosas
              </span>
              <span className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  check_circle
                </span>
              </span>
            </div>
            <p className="text-3xl font-extrabold text-slate-900 mt-2 tabular-nums">
              {summary?.eventosExito ?? 0}
            </p>
            <p className="text-xs text-emerald-700 font-semibold mt-1">
              {successRate}% tasa de éxito en el rango
            </p>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Eventos fallidos
              </span>
              <span className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  gpp_maybe
                </span>
              </span>
            </div>
            <p className="text-3xl font-extrabold text-slate-900 mt-2 tabular-nums">
              {summary?.eventosFallo ?? 0}
            </p>
            <p className="text-xs text-rose-700 font-semibold mt-1">
              {summary?.loginsFallidos ?? 0} intentos de login fallidos
            </p>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Buffer en memoria
              </span>
              <span className="w-9 h-9 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center">
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  memory
                </span>
              </span>
            </div>
            <p className="text-3xl font-extrabold text-slate-900 mt-2 tabular-nums">
              {summary?.eventosEnMemoria ?? 0}
              <span className="text-sm font-semibold text-slate-400">
                {' '}
                / {summary?.capacidadMemoria ?? 500}
              </span>
            </p>
            <p className="text-xs text-teal-700 font-semibold mt-1">
              Lista doblemente enlazada acotada
            </p>
          </div>
        </div>
      )}

      {/* Distribución rápida por módulo */}
      {summary?.porModulo?.length > 0 && (
        <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-xs flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider mr-1">
            Actividad por módulo:
          </span>
          {summary.porModulo.map((item) => {
            const style = MODULE_STYLES[item.modulo] || {
              label: item.modulo,
              badge: 'bg-slate-100 text-slate-700 border-slate-200',
            };
            const isSelected = modulo === item.modulo;
            return (
              <button
                key={item.modulo}
                type="button"
                onClick={() => {
                  setPage(0);
                  setModulo(isSelected ? '' : item.modulo);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-[#006591] text-white border-[#006591] shadow-2xs'
                    : `${style.badge} hover:opacity-85`
                }`}
              >
                <span>{style.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${
                    isSelected ? 'bg-white/20 text-white' : 'bg-white/80 text-slate-700'
                  }`}
                >
                  {item.total}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Panel principal de filtros y fuente */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
        {/* Selector de fuente + presets de fecha */}
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div
            className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200/80 self-start"
            role="tablist"
            aria-label="Fuente de lectura de auditoría"
          >
            <button
              type="button"
              role="tab"
              aria-selected={sourceMode === 'db'}
              onClick={() => {
                setSourceMode('db');
                setPage(0);
              }}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                sourceMode === 'db'
                  ? 'bg-white text-[#006591] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                database
              </span>
              Histórico completo
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sourceMode === 'memory'}
              onClick={() => setSourceMode('memory')}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                sourceMode === 'memory'
                  ? 'bg-white text-[#006591] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                bolt
              </span>
              Recientes en memoria (O(k))
            </button>
          </div>

          {sourceMode === 'db' && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-500">Período:</span>
              {[
                { key: 'today', label: 'Hoy' },
                { key: '7d', label: 'Últimos 7 días' },
                { key: '30d', label: 'Últimos 30 días' },
              ].map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => applyDatePreset(preset.key)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-sky-50 hover:border-sky-200 hover:text-[#006591] text-xs font-semibold text-slate-600 transition-colors cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Controles de filtrado */}
        <form
          onSubmit={handleApplySearch}
          className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3"
        >
          <div className="lg:col-span-3">
            <label htmlFor="audit-search" className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
              Buscar
            </label>
            <div className="relative">
              <span
                className="material-symbols-outlined text-[18px] text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              >
                search
              </span>
              <input
                id="audit-search"
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Usuario, acción, detalle o IP..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 bg-white text-slate-800 placeholder:text-slate-400"
              />
            </div>
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="audit-module" className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
              Módulo
            </label>
            <select
              id="audit-module"
              value={modulo}
              onChange={(e) => {
                setPage(0);
                setModulo(e.target.value);
              }}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white text-slate-800"
            >
              {MODULOS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="audit-result" className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
              Resultado
            </label>
            <select
              id="audit-result"
              value={resultado}
              onChange={(e) => {
                setPage(0);
                setResultado(e.target.value);
              }}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white text-slate-800"
            >
              <option value="">Todos</option>
              <option value="EXITO">Exitoso</option>
              <option value="FALLO">Fallido</option>
            </select>
          </div>

          {sourceMode === 'db' ? (
            <>
              <div className="lg:col-span-2">
                <label htmlFor="audit-from" className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                  Desde
                </label>
                <input
                  id="audit-from"
                  type="date"
                  value={desde}
                  max={hasta || getLocalIsoDate()}
                  onChange={(e) => {
                    setPage(0);
                    setDesde(e.target.value);
                  }}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white text-slate-800"
                />
              </div>

              <div className="lg:col-span-2">
                <label htmlFor="audit-to" className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                  Hasta
                </label>
                <input
                  id="audit-to"
                  type="date"
                  value={hasta}
                  min={desde || undefined}
                  max={getLocalIsoDate()}
                  onChange={(e) => {
                    setPage(0);
                    setHasta(e.target.value);
                  }}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white text-slate-800"
                />
              </div>
            </>
          ) : (
            <div className="lg:col-span-4 flex items-end">
              <div className="w-full px-3 py-2 rounded-xl bg-teal-50 border border-teal-200 text-teal-800 text-xs flex items-center gap-2">
                <span className="material-symbols-outlined text-[16px] shrink-0" aria-hidden="true">
                  bolt
                </span>
                <span>Consultando directamente los últimos eventos en RAM (máx. 500 nodos).</span>
              </div>
            </div>
          )}

          <div className="lg:col-span-1 flex items-end gap-1.5">
            <button
              type="submit"
              className="flex-1 px-3 py-2 rounded-xl bg-[#006591] hover:bg-[#005176] text-white text-xs font-bold transition-colors cursor-pointer"
            >
              Filtrar
            </button>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                title="Limpiar filtros"
                aria-label="Limpiar filtros"
                className="p-2 rounded-xl border border-slate-200 bg-white text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">filter_alt_off</span>
              </button>
            )}
          </div>
        </form>

        {/* Mensaje de error */}
        {error && (
          <div className="m-4 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2.5">
            <span className="material-symbols-outlined text-[18px] text-rose-600 shrink-0" aria-hidden="true">
              error
            </span>
            <span>{error}</span>
          </div>
        )}

        {/* Tabla escritorio */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Fecha y hora</th>
                <th className="py-3 px-4">Usuario</th>
                <th className="py-3 px-4">Módulo</th>
                <th className="py-3 px-4">Acción y detalle</th>
                <th className="py-3 px-4">Resultado</th>
                <th className="py-3 px-4">IP</th>
                <th className="py-3 px-4 text-right">Inspección</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading ? (
                <TableSkeletonRows rows={6} columns={7} />
              ) : displayedEvents.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-14 px-6 text-center">
                    <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
                      <span className="material-symbols-outlined text-[26px]" aria-hidden="true">
                        policy
                      </span>
                    </div>
                    <p className="text-sm font-bold text-slate-800">Sin registros para los filtros aplicados</p>
                    <p className="text-xs text-slate-500 mt-1">
                      Ajusta el rango de fechas o limpia los filtros para ver la actividad del sistema.
                    </p>
                  </td>
                </tr>
              ) : (
                displayedEvents.map((ev, index) => {
                  const modStyle = MODULE_STYLES[ev.modulo] || {
                    label: ev.modulo,
                    badge: 'bg-slate-100 text-slate-700 border-slate-200',
                  };
                  const isSuccess = ev.resultado === 'EXITO';
                  return (
                    <tr
                      key={ev.id ?? `${ev.fechaHora}-${index}`}
                      className="hover:bg-sky-50/40 transition-colors"
                    >
                      <td className="py-3.5 px-4 whitespace-nowrap text-slate-600 font-medium tabular-nums">
                        {formatDateTime(ev.fechaHora)}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2.5">
                          <ProfileAvatar
                            name={ev.usuarioUsername}
                            size={28}
                            title={ev.usuarioUsername}
                          />
                          <div>
                            <p className="font-bold text-slate-800">{ev.usuarioUsername}</p>
                            <p className="text-[11px] text-slate-500">
                              {ROLE_LABELS[ev.usuarioRol] || ev.usuarioRol}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-full border text-[11px] font-bold ${modStyle.badge}`}
                        >
                          {modStyle.label}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 max-w-md">
                        <p className="font-bold text-slate-800 flex items-center gap-1.5 flex-wrap">
                          <span>{formatActionLabel(ev.accion)}</span>
                          {ev.entidad && (
                            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                              {ev.entidad}
                              {ev.entidadId ? `#${ev.entidadId}` : ''}
                            </span>
                          )}
                        </p>
                        <p className="text-slate-500 truncate mt-0.5" title={ev.detalle}>
                          {ev.detalle}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-bold ${
                            isSuccess
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                            {isSuccess ? 'check_circle' : 'cancel'}
                          </span>
                          {isSuccess ? 'Éxito' : 'Fallo'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap font-mono text-[11px] text-slate-500">
                        {ev.ipOrigen || '—'}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedEvent(ev)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:border-sky-300 hover:text-[#006591] hover:bg-sky-50 text-xs font-semibold transition-colors cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                            visibility
                          </span>
                          Detalle
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Tarjetas responsivas para móvil */}
        <div className="md:hidden divide-y divide-slate-100">
          {loading ? (
            <div className="p-4 space-y-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-24 rounded-xl bg-slate-100 animate-pulse" />
              ))}
            </div>
          ) : displayedEvents.length === 0 ? (
            <div className="py-12 px-5 text-center">
              <p className="text-sm font-bold text-slate-800">Sin registros encontrados</p>
              <p className="text-xs text-slate-500 mt-1">Prueba ajustando el período o los filtros.</p>
            </div>
          ) : (
            displayedEvents.map((ev, index) => {
              const modStyle = MODULE_STYLES[ev.modulo] || {
                label: ev.modulo,
                badge: 'bg-slate-100 text-slate-700 border-slate-200',
              };
              const isSuccess = ev.resultado === 'EXITO';
              return (
                <button
                  key={ev.id ?? `${ev.fechaHora}-${index}`}
                  type="button"
                  onClick={() => setSelectedEvent(ev)}
                  className="w-full text-left p-4 hover:bg-slate-50 transition-colors cursor-pointer space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${modStyle.badge}`}
                    >
                      {modStyle.label}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-bold ${
                        isSuccess
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                      }`}
                    >
                      {isSuccess ? 'Éxito' : 'Fallo'}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-slate-900">{formatActionLabel(ev.accion)}</p>
                  <p className="text-xs text-slate-600 line-clamp-2">{ev.detalle}</p>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
                    <span className="font-semibold text-slate-700">
                      {ev.usuarioUsername} ({ROLE_LABELS[ev.usuarioRol] || ev.usuarioRol})
                    </span>
                    <span className="tabular-nums">{formatDateTime(ev.fechaHora)}</span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Paginación (solo en modo BD) */}
        {sourceMode === 'db' && (
          <div className="px-4 sm:px-5 py-3.5 border-t border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
            <span>
              Mostrando{' '}
              <strong className="text-slate-900 tabular-nums">{displayedEvents.length}</strong> de{' '}
              <strong className="text-slate-900 tabular-nums">{eventsPage.totalElements}</strong> eventos
              {eventsPage.totalPages > 0 && (
                <>
                  {' '}
                  · Página <strong className="text-slate-900">{eventsPage.page + 1}</strong> de{' '}
                  <strong className="text-slate-900">{eventsPage.totalPages}</strong>
                </>
              )}
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 0 || loading}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
              >
                Anterior
              </button>
              <button
                type="button"
                disabled={page + 1 >= eventsPage.totalPages || loading}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
              >
                Siguiente
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal de detalle del evento */}
      <Modal
        open={Boolean(selectedEvent)}
        onClose={() => setSelectedEvent(null)}
        title={selectedEvent ? formatActionLabel(selectedEvent.accion) : 'Detalle del evento'}
        subtitle={selectedEvent ? `Registro inmutable #${selectedEvent.id ?? 'RAM'}` : ''}
        icon={selectedEvent?.resultado === 'FALLO' ? 'gpp_maybe' : 'verified_user'}
        iconTone={selectedEvent?.resultado === 'FALLO' ? 'danger' : 'primary'}
        size="lg"
      >
        {selectedEvent && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[11px] font-bold uppercase text-slate-400 block">Fecha y hora</span>
                <span className="text-slate-800 font-bold mt-0.5 block tabular-nums">
                  {formatDateTime(selectedEvent.fechaHora)}
                </span>
                <span className="text-[11px] font-mono text-slate-400 block mt-0.5">
                  {selectedEvent.fechaHora}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[11px] font-bold uppercase text-slate-400 block">Actor</span>
                <span className="text-slate-800 font-bold mt-0.5 block">
                  {selectedEvent.usuarioUsername}
                </span>
                <span className="text-[11px] text-slate-500 block mt-0.5">
                  Rol: {ROLE_LABELS[selectedEvent.usuarioRol] || selectedEvent.usuarioRol}
                  {selectedEvent.usuarioId ? ` · ID #${selectedEvent.usuarioId}` : ''}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[11px] font-bold uppercase text-slate-400 block">Módulo y entidad</span>
                <span className="text-slate-800 font-bold mt-0.5 block">
                  {MODULE_STYLES[selectedEvent.modulo]?.label || selectedEvent.modulo}
                </span>
                <span className="text-[11px] font-mono text-slate-500 block mt-0.5">
                  {selectedEvent.entidad || 'Sin entidad'}
                  {selectedEvent.entidadId ? ` #${selectedEvent.entidadId}` : ''}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[11px] font-bold uppercase text-slate-400 block">Resultado e IP</span>
                <span
                  className={`inline-flex items-center gap-1 font-bold mt-0.5 ${
                    selectedEvent.resultado === 'EXITO' ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {selectedEvent.resultado === 'EXITO' ? 'Operación exitosa' : 'Operación fallida'}
                </span>
                <span className="text-[11px] font-mono text-slate-500 block mt-0.5">
                  IP: {selectedEvent.ipOrigen || 'No disponible'}
                </span>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-white border border-slate-200">
              <span className="text-[11px] font-bold uppercase text-slate-400 block mb-1.5">
                Descripción detallada
              </span>
              <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap break-words">
                {selectedEvent.detalle}
              </p>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
