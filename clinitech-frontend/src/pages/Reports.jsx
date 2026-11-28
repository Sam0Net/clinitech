import { useEffect, useState } from 'react';
import { api } from '../api';
import { KpiSkeletonGrid, TableSkeletonRows } from '../components/Skeleton';
import {
  getDaysAgoLocalIsoDate,
  getLocalIsoDate,
  getMonthStartLocalIsoDate,
} from '../utils/dates';

const DONUT_RADIUS = 52;
const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS;

export default function Reports() {
  const hoy = getLocalIsoDate();
  const haceUnMes = getDaysAgoLocalIsoDate(30);

  const [desde, setDesde] = useState(haceUnMes);
  const [hasta, setHasta] = useState(hoy);
  const [activePreset, setActivePreset] = useState('30d');
  const [reporte, setReporte] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const cargarReporte = async (rangeDesde = desde, rangeHasta = hasta) => {
    if (rangeDesde && rangeHasta && rangeDesde > rangeHasta) {
      setError('La fecha inicial ("Desde") no puede ser posterior a la fecha final ("Hasta").');
      return;
    }
    try {
      setLoading(true);
      setError('');
      const data = await api(`/api/reportes/administrativo?desde=${rangeDesde}&hasta=${rangeHasta}`);
      setReporte(data);
    } catch (err) {
      setError(err.message || 'Error al compilar el reporte estadístico.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    cargarReporte(haceUnMes, hoy);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const presets = [
    { id: 'hoy', label: 'Hoy', desde: hoy, hasta: hoy },
    { id: '7d', label: '7 días', desde: getDaysAgoLocalIsoDate(7), hasta: hoy },
    { id: '30d', label: '30 días', desde: haceUnMes, hasta: hoy },
    { id: 'mes', label: 'Este mes', desde: getMonthStartLocalIsoDate(), hasta: hoy },
  ];

  const handleSelectPreset = (preset) => {
    setActivePreset(preset.id);
    setDesde(preset.desde);
    setHasta(preset.hasta);
    cargarReporte(preset.desde, preset.hasta);
  };

  const totalCitas = reporte?.totalCitas || 0;
  const atendidas = reporte?.citasAtendidas || 0;
  const canceladas = reporte?.citasCanceladas || 0;
  const pendientes = Math.max(0, totalCitas - atendidas - canceladas);

  const pctAtendidas = totalCitas > 0 ? Math.round((atendidas / totalCitas) * 100) : 0;
  const pctCanceladas = totalCitas > 0 ? Math.round((canceladas / totalCitas) * 100) : 0;
  const pctPendientes = totalCitas > 0 ? Math.max(0, 100 - pctAtendidas - pctCanceladas) : 0;

  const atendidasStroke = totalCitas > 0 ? (atendidas / totalCitas) * DONUT_CIRCUMFERENCE : 0;
  const canceladasStroke = totalCitas > 0 ? (canceladas / totalCitas) * DONUT_CIRCUMFERENCE : 0;
  const pendientesStroke = totalCitas > 0 ? (pendientes / totalCitas) * DONUT_CIRCUMFERENCE : 0;

  const maxCitas = reporte?.medicosMasSolicitados?.length
    ? Math.max(...reporte.medicosMasSolicitados.map((m) => m.citas || 1))
    : 1;

  return (
    <div className="space-y-8 animate-in fade-in">
      {/* Encabezado y Selector de Fechas */}
      <div className="flex flex-col xl:flex-row xl:items-end xl:justify-between gap-4 pb-3 border-b border-slate-200">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Informes y Estadísticas Clínicas
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Indicadores asistenciales, distribución de resultados y ranking de demanda médica.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 self-start xl:self-auto">
          {/* Atajos rápidos */}
          <div className="inline-flex bg-slate-200/80 p-1 rounded-xl self-start">
            {presets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectPreset(preset)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  activePreset === preset.id
                    ? 'bg-white text-[#006591] shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          {/* Filtro manual de rango */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setActivePreset('custom');
              cargarReporte();
            }}
            className="flex flex-row items-center gap-2 bg-white p-2 rounded-2xl border border-slate-200 shadow-xs flex-wrap sm:flex-nowrap"
          >
            <div className="flex items-center gap-1.5">
              <label htmlFor="rep-desde" className="text-xs font-bold text-slate-700 whitespace-nowrap">
                Desde:
              </label>
              <input
                id="rep-desde"
                type="date"
                value={desde}
                max={hasta || hoy}
                onChange={(e) => {
                  setDesde(e.target.value);
                  setActivePreset('custom');
                }}
                className="text-xs px-2.5 py-1.5 border border-slate-300 rounded-xl bg-white text-slate-800 font-medium focus:border-[#006591] focus:ring-2 focus:ring-[#006591]/20 outline-none min-h-[36px] w-32 sm:w-36"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <label htmlFor="rep-hasta" className="text-xs font-bold text-slate-700 whitespace-nowrap">
                Hasta:
              </label>
              <input
                id="rep-hasta"
                type="date"
                value={hasta}
                min={desde}
                onChange={(e) => {
                  setHasta(e.target.value);
                  setActivePreset('custom');
                }}
                className="text-xs px-2.5 py-1.5 border border-slate-300 rounded-xl bg-white text-slate-800 font-medium focus:border-[#006591] focus:ring-2 focus:ring-[#006591]/20 outline-none min-h-[36px] w-32 sm:w-36"
              />
            </div>

            <button
              type="submit"
              className="shrink-0 px-4 py-1.5 bg-[#006591] hover:bg-[#004d70] text-white rounded-xl text-xs font-bold transition-all shadow-xs min-h-[36px] flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]">filter_alt</span>
              Filtrar
            </button>
          </form>
        </div>
      </div>

      {error && (
        <div role="alert" aria-live="polite" className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-3 shadow-xs">
          <span className="material-symbols-outlined text-rose-600 text-[20px] shrink-0 mt-0.5" aria-hidden="true">
            error
          </span>
          <div className="text-xs text-rose-800 font-medium">{error}</div>
        </div>
      )}

      {/* Tarjetas Resumen de Indicadores Clave */}
      {loading ? (
        <KpiSkeletonGrid count={5} columnsClass="grid-cols-1 sm:grid-cols-2 lg:grid-cols-5" />
      ) : (
        reporte && (
          <section aria-label="Tarjetas de indicadores de gestión" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs hover:shadow-md transition-shadow">
              <span className="text-xs uppercase font-extrabold text-slate-500 tracking-wider">Total Citas</span>
              <p className="text-3xl font-extrabold text-slate-900 mt-2 tabular-nums">{totalCitas}</p>
              <span className="text-[11px] text-slate-500 mt-1 block">En el período consultado</span>
            </div>

            <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs hover:shadow-md transition-shadow">
              <span className="text-xs uppercase font-extrabold text-emerald-700 tracking-wider">Atendidas</span>
              <p className="text-3xl font-extrabold text-emerald-700 mt-2 tabular-nums">{atendidas}</p>
              <span className="text-[11px] text-emerald-600 font-medium mt-1 block tabular-nums">
                {pctAtendidas}% de cumplimiento
              </span>
            </div>

            <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs hover:shadow-md transition-shadow">
              <span className="text-xs uppercase font-extrabold text-rose-700 tracking-wider">Canceladas</span>
              <p className="text-3xl font-extrabold text-rose-700 mt-2 tabular-nums">{canceladas}</p>
              <span className="text-[11px] text-rose-600 font-medium mt-1 block tabular-nums">
                {pctCanceladas}% de cancelación
              </span>
            </div>

            <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs hover:shadow-md transition-shadow">
              <span className="text-xs uppercase font-extrabold text-[#006591] tracking-wider">Médicos Activos</span>
              <p className="text-3xl font-extrabold text-[#006591] mt-2 tabular-nums">{reporte.medicosActivos}</p>
              <span className="text-[11px] text-sky-700 font-medium mt-1 block">Con atenciones brindadas</span>
            </div>

            <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs hover:shadow-md transition-shadow">
              <span className="text-xs uppercase font-extrabold text-[#006591] tracking-wider">Pacientes Atendidos</span>
              <p className="text-3xl font-extrabold text-[#006591] mt-2 tabular-nums">{reporte.pacientesActivos}</p>
              <span className="text-[11px] text-sky-700 font-medium mt-1 block">Usuarios únicos</span>
            </div>
          </section>
        )
      )}

      {/* Distribución Visual + Ranking de Médicos */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Gráfico Donut SVG de Distribución de Citas */}
        <section
          aria-labelledby="distribucion-citas-heading"
          className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-5"
        >
          <div className="pb-3 border-b border-slate-100">
            <h2 id="distribucion-citas-heading" className="text-base font-bold text-slate-900 flex items-center gap-2">
              <span className="material-symbols-outlined text-[#006591]">donut_large</span>
              Distribución de Citas
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Proporción entre atenciones completadas, pendientes y canceladas.
            </p>
          </div>

          <div className="flex items-center justify-center py-2">
            <div className="relative w-36 h-36">
              <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90" role="img" aria-label={`Tasa de atención ${pctAtendidas}%`}>
                <circle
                  cx="70"
                  cy="70"
                  r={DONUT_RADIUS}
                  fill="none"
                  stroke="#e2e8f0"
                  strokeWidth="16"
                />
                {totalCitas > 0 && (
                  <>
                    <circle
                      cx="70"
                      cy="70"
                      r={DONUT_RADIUS}
                      fill="none"
                      stroke="#059669"
                      strokeWidth="16"
                      strokeDasharray={`${atendidasStroke} ${DONUT_CIRCUMFERENCE}`}
                      strokeDashoffset={0}
                      className="transition-all duration-500"
                    />
                    <circle
                      cx="70"
                      cy="70"
                      r={DONUT_RADIUS}
                      fill="none"
                      stroke="#0284c7"
                      strokeWidth="16"
                      strokeDasharray={`${pendientesStroke} ${DONUT_CIRCUMFERENCE}`}
                      strokeDashoffset={-atendidasStroke}
                      className="transition-all duration-500"
                    />
                    <circle
                      cx="70"
                      cy="70"
                      r={DONUT_RADIUS}
                      fill="none"
                      stroke="#e11d48"
                      strokeWidth="16"
                      strokeDasharray={`${canceladasStroke} ${DONUT_CIRCUMFERENCE}`}
                      strokeDashoffset={-(atendidasStroke + pendientesStroke)}
                      className="transition-all duration-500"
                    />
                  </>
                )}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-2xl font-extrabold text-slate-900 tabular-nums">{pctAtendidas}%</span>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Atendidas</span>
              </div>
            </div>
          </div>

          <div className="space-y-2.5 text-xs">
            {[
              { label: 'Atendidas', count: atendidas, pct: pctAtendidas, dot: 'bg-emerald-600' },
              { label: 'Programadas / En sala', count: pendientes, pct: pctPendientes, dot: 'bg-sky-600' },
              { label: 'Canceladas', count: canceladas, pct: pctCanceladas, dot: 'bg-rose-600' },
            ].map((item) => (
              <div key={item.label} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                <div className="flex items-center gap-2 min-w-0">
                  <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${item.dot}`} aria-hidden="true" />
                  <span className="font-semibold text-slate-700 truncate">{item.label}</span>
                </div>
                <span className="font-mono font-bold text-slate-900 shrink-0 tabular-nums">
                  {item.count} <span className="text-slate-400 font-normal">({item.pct}%)</span>
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Ranking Accesible de Médicos Más Solicitados */}
        <section
          aria-labelledby="ranking-medicos-heading"
          className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden"
        >
          <div className="p-6 border-b border-slate-200">
            <h2 id="ranking-medicos-heading" className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <span className="material-symbols-outlined text-[#006591]">leaderboard</span>
              Ranking de Médicos con Mayor Número de Citas
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Distribución proporcional de volumen de atenciones médicas en el período seleccionado.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <caption className="sr-only">Ranking de médicos con mayor volumen de citas</caption>
              <thead className="bg-slate-100/80 text-xs font-bold uppercase tracking-wider text-slate-700 border-b border-slate-200">
                <tr>
                  <th scope="col" className="py-3 px-4 w-24">Posición</th>
                  <th scope="col" className="py-3 px-4">Médico</th>
                  <th scope="col" className="py-3 px-4">Demanda Proporcional</th>
                  <th scope="col" className="py-3 px-4 text-right">Total Citas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {loading ? (
                  <TableSkeletonRows rows={4} columns={4} />
                ) : !reporte?.medicosMasSolicitados || reporte.medicosMasSolicitados.length === 0 ? (
                  <tr>
                    <td colSpan="4" className="py-10 text-center text-xs text-slate-500">
                      No se registran citas en este rango de fechas.
                    </td>
                  </tr>
                ) : (
                  reporte.medicosMasSolicitados.map((m, index) => {
                    const percentage = Math.round((m.citas / maxCitas) * 100);
                    return (
                      <tr key={m.medicoId} className="hover:bg-slate-50 transition-colors">
                        <td className="py-3.5 px-4">
                          {index === 0 ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-amber-100 text-amber-900 border border-amber-300 font-extrabold text-xs rounded-full tabular-nums">
                              <span className="material-symbols-outlined text-[14px] text-amber-600" aria-hidden="true">workspace_premium</span>
                              #1
                            </span>
                          ) : index === 1 ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-slate-200 text-slate-800 border border-slate-300 font-extrabold text-xs rounded-full tabular-nums">
                              <span className="material-symbols-outlined text-[14px] text-slate-600" aria-hidden="true">military_tech</span>
                              #2
                            </span>
                          ) : index === 2 ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-orange-100 text-orange-900 border border-orange-300 font-extrabold text-xs rounded-full tabular-nums">
                              <span className="material-symbols-outlined text-[14px] text-orange-700" aria-hidden="true">military_tech</span>
                              #3
                            </span>
                          ) : (
                            <span className="text-xs font-bold text-slate-500 pl-2 tabular-nums">#{index + 1}</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 font-bold text-slate-900">{m.nombre}</td>
                        <td className="py-3.5 px-4">
                          <div className="w-full max-w-xs bg-slate-100 rounded-full h-2.5 overflow-hidden">
                            <div
                              className="bg-[#006591] h-2.5 rounded-full transition-all duration-500"
                              style={{ width: `${percentage}%` }}
                              aria-valuenow={percentage}
                              aria-valuemin="0"
                              aria-valuemax="100"
                              role="progressbar"
                            />
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-bold text-slate-900 text-sm tabular-nums">
                          {m.citas}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
