import { useEffect, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { api } from '../api';
import Cie10Autocomplete from '../components/Cie10Autocomplete';
import { KpiSkeletonGrid, TableSkeletonRows } from '../components/Skeleton';
import { useToast } from '../components/ToastProvider';
import { calculateAgeYears, getLocalIsoDate } from '../utils/dates';
import { downloadPrescriptionPdf } from '../utils/prescriptionPdf';

function getGreetingByHour() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Buenos días';
  if (hour < 19) return 'Buenas tardes';
  return 'Buenas noches';
}

export default function Dashboard() {
  const toast = useToast();
  const activeConsultationRef = useRef(null);
  const user = JSON.parse(localStorage.getItem('clinitech_user') || '{}');
  if (user.role === 'PACIENTE') {
    return <Navigate to="/appointments" replace />;
  }
  const isMedico = user.role === 'MEDICO';
  const isAdminOrRecepcion = user.role === 'ADMIN' || user.role === 'RECEPCIONISTA';

  // Estados generales
  const [citas, setCitas] = useState([]);
  const [medicos, setMedicos] = useState([]);
  const [medicoSeleccionado, setMedicoSeleccionado] = useState(user.medicoId || '');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Cola de Triaje
  const [colaTriaje, setColaTriaje] = useState([]);
  const [loadingCola, setLoadingCola] = useState(false);
  const [llamando, setLlamando] = useState(false);

  // Llamar al Siguiente Paciente y Atender
  const [citaActiva, setCitaActiva] = useState(null);
  const [pacienteActivo, setPacienteActivo] = useState(null);
  const [loadingPacienteActivo, setLoadingPacienteActivo] = useState(false);
  const [diagnostico, setDiagnostico] = useState('');
  const [tratamiento, setTratamiento] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const [guardandoConsulta, setGuardandoConsulta] = useState(false);
  const [ultimaConsultaEmitida, setUltimaConsultaEmitida] = useState(null);
  const [descargandoReceta, setDescargandoReceta] = useState(false);

  const cargarDatosGenerales = async () => {
    try {
      setLoading(true);
      setError('');
      const [citasData, medicosData] = await Promise.all([
        api('/api/citas'),
        api('/api/medicos'),
      ]);
      const listCitas = Array.isArray(citasData) ? citasData : (citasData?.content || []);
      const listMedicos = Array.isArray(medicosData) ? medicosData : (medicosData?.content || []);
      setCitas(listCitas);
      setMedicos(listMedicos);

      if (!isMedico && !medicoSeleccionado && listMedicos.length > 0) {
        setMedicoSeleccionado(listMedicos[0].id);
      }
    } catch (err) {
      setError(err.message || 'Error al sincronizar datos generales.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    cargarDatosGenerales();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cargarColaTriaje = async (idMedico) => {
    if (!idMedico) return;
    setLoadingCola(true);
    try {
      const hoy = getLocalIsoDate();
      const data = await api(`/api/citas/cola-atencion?medicoId=${idMedico}&fecha=${hoy}`);
      setColaTriaje(Array.isArray(data) ? data : []);
    } catch {
      setColaTriaje([]);
    } finally {
      setLoadingCola(false);
    }
  };

  useEffect(() => {
    if (isMedico && user.medicoId) {
      cargarColaTriaje(user.medicoId);
    } else if (medicoSeleccionado) {
      cargarColaTriaje(medicoSeleccionado);
    }
  }, [medicoSeleccionado, isMedico, user.medicoId]);

  // Cargar datos clínicos críticos (alergias y antecedentes) al abrir la ficha de atención
  useEffect(() => {
    if (!citaActiva?.pacienteId) {
      setPacienteActivo(null);
      return;
    }
    let cancelled = false;
    setLoadingPacienteActivo(true);
    api(`/api/pacientes/${citaActiva.pacienteId}`)
      .then((pac) => {
        if (!cancelled) setPacienteActivo(pac);
      })
      .catch(() => {
        if (!cancelled) setPacienteActivo(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingPacienteActivo(false);
      });
    return () => {
      cancelled = true;
    };
  }, [citaActiva?.pacienteId]);

  const abrirFichaAtencion = (cita) => {
    setCitaActiva(cita);
    window.setTimeout(() => {
      activeConsultationRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleLlamarSiguiente = async () => {
    const medId = isMedico ? user.medicoId : medicoSeleccionado;
    if (!medId) {
      const msg = 'Por favor, selecciona un médico asignado para llamar al siguiente paciente.';
      setError(msg);
      toast.error(msg);
      return;
    }
    setError('');
    setSuccess('');
    setLlamando(true);
    try {
      const hoy = getLocalIsoDate();
      const siguiente = await api(`/api/citas/cola-atencion/siguiente?medicoId=${medId}&fecha=${hoy}`);
      abrirFichaAtencion(siguiente);
      const msg = `Llamando al paciente: ${siguiente.pacienteNombre} (Prioridad: ${siguiente.prioridad})`;
      setSuccess(msg);
      toast.info(msg);
    } catch (err) {
      const msg = err.message || 'No hay más pacientes pendientes en espera para este médico hoy.';
      setError(msg);
      toast.error(msg);
    } finally {
      setLlamando(false);
    }
  };

  const handleFinalizarAtencion = async (e) => {
    e.preventDefault();
    if (!citaActiva) return;
    setGuardandoConsulta(true);
    setError('');
    setSuccess('');
    try {
      const consultaGuardada = await api('/api/consultas', {
        method: 'POST',
        body: {
          citaId: citaActiva.id,
          diagnostico,
          tratamiento,
          observaciones,
        },
      });
      setUltimaConsultaEmitida({
        consulta: {
          ...consultaGuardada,
          pacienteNombre: citaActiva.pacienteNombre,
        },
        paciente: pacienteActivo,
      });
      const msg = `Atención completada para ${citaActiva.pacienteNombre}. Registro clínico guardado.`;
      setSuccess(msg);
      toast.success(msg);
      setCitaActiva(null);
      setPacienteActivo(null);
      setDiagnostico('');
      setTratamiento('');
      setObservaciones('');

      cargarDatosGenerales();
      const medId = isMedico ? user.medicoId : medicoSeleccionado;
      if (medId) cargarColaTriaje(medId);
    } catch (err) {
      const msg = err.message || 'No se pudo registrar la consulta médica.';
      setError(msg);
      toast.error(msg);
    } finally {
      setGuardandoConsulta(false);
    }
  };

  const hoyStr = getLocalIsoDate();
  const citasHoy = citas.filter((c) => c.fechaHora && getLocalIsoDate(c.fechaHora) === hoyStr);

  const programadasHoy = citasHoy.filter(
    (c) => c.estado === 'PENDIENTE' || c.estado === 'CONFIRMADA' || c.estado === 'REPROGRAMADA'
  ).length;

  const urgentesHoy = citasHoy.filter(
    (c) =>
      c.prioridad === 'URGENTE' &&
      (c.estado === 'PENDIENTE' || c.estado === 'CONFIRMADA' || c.estado === 'REPROGRAMADA')
  ).length;

  const atencionesHoy = citasHoy.filter(
    (c) => c.estado === 'COMPLETADA' || c.estado === 'ATENDIDA'
  ).length;

  const totalActivasHoy = programadasHoy + atencionesHoy;
  const progresoJornada =
    totalActivasHoy > 0 ? Math.round((atencionesHoy / totalActivasHoy) * 100) : 0;

  // Mostrar citas de hoy primero y completar hasta 8 registros más recientes
  const actividadReciente = [...citas]
    .sort((a, b) => new Date(b.fechaHora) - new Date(a.fechaHora))
    .slice(0, 8);

  const edadPacienteActivo = calculateAgeYears(pacienteActivo?.fechaNacimiento);

  return (
    <div className="space-y-8 animate-in fade-in">
      {/* Encabezado contextual y accesos rápidos */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <p className="text-xs font-bold text-[#006591] mb-0.5">
            {getGreetingByHour()}, {user.username || 'equipo clínico'}
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            {isMedico ? 'Consultorio y Atención Médica' : 'Panel de Control y Triaje'}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {isMedico
              ? 'Gestión prioritaria de pacientes en espera y registro de atenciones clínicas.'
              : 'Monitoreo clínico del día, cola de triaje y actividad reciente.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start">
          <Link
            to="/appointments"
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-white border border-slate-300 text-slate-700 hover:text-[#006591] hover:border-[#006591] font-semibold text-xs rounded-xl shadow-2xs transition-all min-h-[42px]"
          >
            <span className="material-symbols-outlined text-[17px]">calendar_month</span>
            Agenda
          </Link>
          <Link
            to="/history"
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-white border border-slate-300 text-slate-700 hover:text-[#006591] hover:border-[#006591] font-semibold text-xs rounded-xl shadow-2xs transition-all min-h-[42px]"
          >
            <span className="material-symbols-outlined text-[17px]">person_search</span>
            Pacientes
          </Link>
          <button
            type="button"
            onClick={() => {
              cargarDatosGenerales();
              const medId = isMedico ? user.medicoId : medicoSeleccionado;
              if (medId) cargarColaTriaje(medId);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#006591] hover:bg-[#004d70] text-white font-bold text-xs rounded-xl shadow-xs transition-all min-h-[42px] cursor-pointer"
            aria-label="Actualizar datos clínicos"
          >
            <span className="material-symbols-outlined text-[18px]">refresh</span>
            Actualizar
          </button>
        </div>
      </div>

      {/* Alertas Accesibles */}
      {error && (
        <div
          role="alert"
          aria-live="polite"
          className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-3 shadow-xs"
        >
          <span className="material-symbols-outlined text-rose-600 text-[20px] shrink-0 mt-0.5" aria-hidden="true">
            error
          </span>
          <div className="text-xs text-rose-800 font-medium">{error}</div>
        </div>
      )}

      {success && (
        <div
          role="alert"
          aria-live="polite"
          className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-3 shadow-xs"
        >
          <span className="material-symbols-outlined text-emerald-600 text-[20px] shrink-0 mt-0.5" aria-hidden="true">
            check_circle
          </span>
          <div className="text-xs text-emerald-800 font-medium">{success}</div>
        </div>
      )}

      {/* Tarjetas de Métricas del Día */}
      {loading ? (
        <KpiSkeletonGrid count={3} columnsClass="grid-cols-1 sm:grid-cols-3" />
      ) : (
        <section aria-label="Métricas del día" className="grid grid-cols-1 sm:grid-cols-3 gap-5">
          <div className="bg-white rounded-2xl p-6 border border-slate-200/90 shadow-xs hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Citas Pendientes Hoy
              </span>
              <div className="w-11 h-11 rounded-xl bg-sky-50 text-[#006591] flex items-center justify-center">
                <span className="material-symbols-outlined text-[24px]">calendar_month</span>
              </div>
            </div>
            <p className="text-3xl sm:text-4xl font-extrabold text-slate-900 mt-3 tabular-nums">
              {programadasHoy}
            </p>
            <p className="text-xs text-slate-500 mt-1">Programadas o en sala de espera</p>
          </div>

          <div className="bg-white rounded-2xl p-6 border border-slate-200/90 shadow-xs hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-rose-700">
                Casos Urgentes
              </span>
              <div className="w-11 h-11 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
                <span className="material-symbols-outlined text-[24px]">emergency</span>
              </div>
            </div>
            <p className="text-3xl sm:text-4xl font-extrabold text-rose-700 mt-3 tabular-nums">
              {urgentesHoy}
            </p>
            <p className="text-xs text-rose-600 font-medium mt-1">
              {urgentesHoy > 0 ? 'Atención prioritaria requerida hoy' : 'Sin urgencias pendientes hoy'}
            </p>
          </div>

          <div className="bg-white rounded-2xl p-6 border border-slate-200/90 shadow-xs hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                Atenciones Realizadas
              </span>
              <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <span className="material-symbols-outlined text-[24px]">verified</span>
              </div>
            </div>
            <div className="flex items-baseline justify-between mt-3">
              <p className="text-3xl sm:text-4xl font-extrabold text-emerald-700 tabular-nums">
                {atencionesHoy}
              </p>
              <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full tabular-nums">
                {progresoJornada}% avance
              </span>
            </div>
            <div className="mt-2.5 w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
              <div
                className="bg-emerald-600 h-1.5 rounded-full transition-all duration-500"
                style={{ width: `${progresoJornada}%` }}
                role="progressbar"
                aria-valuenow={progresoJornada}
                aria-valuemin="0"
                aria-valuemax="100"
                aria-label="Progreso de atenciones del día"
              />
            </div>
          </div>
        </section>
      )}

      {/* Sección: Cola de Atención y Triaje del Día */}
      <section aria-labelledby="triaje-heading" className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <h2 id="triaje-heading" className="text-lg font-bold text-slate-900 flex items-center gap-2.5">
              <span className="material-symbols-outlined text-[#006591]">clinical_notes</span>
              Cola de Atención y Triaje del Día
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Ordenación automatizada por orden de llegada con máxima prioridad para casos de urgencia médica.
            </p>
          </div>

          <div className="flex flex-row items-center gap-2.5 sm:gap-3 flex-wrap sm:flex-nowrap shrink-0">
            {isAdminOrRecepcion && (
              <div className="flex items-center gap-2">
                <label htmlFor="select-medico-triaje" className="text-xs font-bold text-slate-700 whitespace-nowrap">
                  Médico:
                </label>
                <select
                  id="select-medico-triaje"
                  value={medicoSeleccionado}
                  onChange={(e) => setMedicoSeleccionado(e.target.value)}
                  className="px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white text-slate-800 font-medium focus:border-[#006591] focus:ring-2 focus:ring-[#006591]/20 outline-none min-h-[42px] max-w-[260px]"
                >
                  <option value="">Selecciona médico a consultar...</option>
                  {medicos.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nombreCompleto || `${m.nombres} ${m.apellidos}`} ({m.especialidad?.nombre || 'General'})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={handleLlamarSiguiente}
              disabled={llamando}
              className="shrink-0 bg-[#006591] hover:bg-[#004d70] disabled:opacity-60 text-white px-4 sm:px-5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 shadow-sm transition-all min-h-[42px] whitespace-nowrap cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px] sm:text-[20px]">record_voice_over</span>
              {llamando ? 'Llamando...' : 'Llamar Siguiente Paciente'}
            </button>
          </div>
        </div>

        {/* Ficha Activa de Consulta Médica con Alerta de Alergias y Antecedentes */}
        {citaActiva && (
          <div
            ref={activeConsultationRef}
            role="region"
            aria-label="Ficha de atención activa"
            className="scroll-mt-24 p-6 bg-sky-50/70 border-2 border-[#006591] rounded-2xl space-y-5 animate-in fade-in"
          >
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 pb-4 border-b border-sky-200">
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#006591] text-white text-[11px] font-extrabold rounded-full uppercase tracking-wider">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" aria-hidden="true" />
                  En Atención Clínica Activa
                </span>
                <h3 className="text-xl font-extrabold text-slate-900">
                  {citaActiva.pacienteNombre}
                </h3>
                <p className="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1">
                  {pacienteActivo?.dni && (
                    <span className="font-mono font-semibold text-slate-700">
                      DNI: {pacienteActivo.dni}
                    </span>
                  )}
                  {edadPacienteActivo !== null && (
                    <span className="font-semibold text-slate-700">{edadPacienteActivo} años</span>
                  )}
                  <span>
                    <strong className="text-slate-800">Motivo:</strong> {citaActiva.motivoConsulta}
                  </span>
                  <span>
                    <strong className="text-slate-800">Prioridad:</strong>{' '}
                    <span
                      className={`font-bold ${
                        citaActiva.prioridad === 'URGENTE' ? 'text-rose-700' : 'text-[#006591]'
                      }`}
                    >
                      {citaActiva.prioridad}
                    </span>
                  </span>
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setCitaActiva(null);
                  setPacienteActivo(null);
                }}
                className="px-3 py-1.5 text-xs text-slate-600 hover:text-slate-900 font-semibold bg-white hover:bg-slate-50 rounded-lg border border-slate-300 self-start cursor-pointer"
              >
                Cerrar ficha
              </button>
            </div>

            {/* Panel de Seguridad Clínica: Alergias y Antecedentes */}
            {!loadingPacienteActivo && pacienteActivo && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div
                  className={`p-3.5 rounded-xl border flex items-start gap-2.5 ${
                    pacienteActivo.alergias
                      ? 'bg-rose-50 border-rose-300 text-rose-900'
                      : 'bg-white border-slate-200 text-slate-700'
                  }`}
                >
                  <span
                    className={`material-symbols-outlined text-[20px] shrink-0 mt-0.5 ${
                      pacienteActivo.alergias ? 'text-rose-600' : 'text-emerald-600'
                    }`}
                    aria-hidden="true"
                  >
                    {pacienteActivo.alergias ? 'warning' : 'verified_user'}
                  </span>
                  <div className="text-xs">
                    <span className="font-extrabold uppercase tracking-wider text-[10px] block">
                      {pacienteActivo.alergias ? 'Alerta de Alergias' : 'Alergias'}
                    </span>
                    <p className="font-semibold mt-0.5">
                      {pacienteActivo.alergias || 'Sin alergias registradas'}
                    </p>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-white border border-slate-200 flex items-start gap-2.5 text-slate-700">
                  <span className="material-symbols-outlined text-[20px] text-[#006591] shrink-0 mt-0.5" aria-hidden="true">
                    medical_information
                  </span>
                  <div className="text-xs">
                    <span className="font-extrabold uppercase tracking-wider text-[10px] text-slate-500 block">
                      Antecedentes Médicos
                    </span>
                    <p className="font-medium text-slate-800 mt-0.5">
                      {pacienteActivo.historialMedico || 'Sin antecedentes registrados'}
                    </p>
                  </div>
                </div>
              </div>
            )}

            <form onSubmit={handleFinalizarAtencion} className="space-y-4">
              <div>
                <label htmlFor="diagnostico-input" className="text-xs font-bold text-slate-800 block mb-1">
                  Diagnóstico Clínico (CIE-10) <span className="text-rose-600" aria-hidden="true">*</span>
                </label>
                <Cie10Autocomplete
                  id="diagnostico-input"
                  required
                  value={diagnostico}
                  onChange={setDiagnostico}
                  placeholder="Busca por código CIE-10 (ej. J02, I10) o síntoma/enfermedad..."
                />
              </div>

              <div>
                <label htmlFor="tratamiento-input" className="text-xs font-bold text-slate-800 block mb-1">
                  Tratamiento y Receta Médica <span className="text-rose-600" aria-hidden="true">*</span>
                </label>
                <textarea
                  id="tratamiento-input"
                  required
                  rows={3}
                  placeholder="Medicamentos recetados, posología, indicaciones de reposo..."
                  value={tratamiento}
                  onChange={(e) => setTratamiento(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm bg-white text-slate-900 focus:border-[#006591] focus:ring-2 focus:ring-[#006591]/20 outline-none"
                />
              </div>

              <div>
                <label htmlFor="observaciones-input" className="text-xs font-bold text-slate-800 block mb-1">
                  Observaciones Adicionales
                </label>
                <input
                  id="observaciones-input"
                  type="text"
                  placeholder="Próximo control sugerido, derivación recomendada, signos de alarma..."
                  value={observaciones}
                  onChange={(e) => setObservaciones(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm bg-white text-slate-900 focus:border-[#006591] focus:ring-2 focus:ring-[#006591]/20 outline-none"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setCitaActiva(null);
                    setPacienteActivo(null);
                  }}
                  className="px-4 py-2 border border-slate-300 text-slate-700 hover:bg-slate-100 rounded-xl text-xs font-semibold min-h-[40px] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={guardandoConsulta}
                  className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white px-5 py-2.5 rounded-xl text-xs font-bold shadow-sm flex items-center gap-2 min-h-[40px] cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px]">verified</span>
                  {guardandoConsulta ? 'Guardando consulta...' : 'Finalizar Consulta Médica'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Banner de Receta PDF lista tras finalizar una consulta */}
        {ultimaConsultaEmitida && (
          <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs text-emerald-900">
              <span className="material-symbols-outlined text-emerald-600 text-[20px] shrink-0 mt-0.5" aria-hidden="true">
                prescriptions
              </span>
              <div>
                <p className="font-bold text-sm">
                  Receta lista para {ultimaConsultaEmitida.consulta?.pacienteNombre || 'el paciente'}
                </p>
                <p className="text-emerald-800 mt-0.5">
                  Diagnóstico: {ultimaConsultaEmitida.consulta?.diagnostico}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={descargandoReceta}
                onClick={async () => {
                  setDescargandoReceta(true);
                  try {
                    await downloadPrescriptionPdf(ultimaConsultaEmitida);
                    toast.success('Receta médica descargada en PDF con código QR.');
                  } catch (err) {
                    toast.error(err.message || 'No se pudo generar la receta PDF.');
                  } finally {
                    setDescargandoReceta(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#006591] hover:bg-[#004d70] disabled:opacity-60 text-white rounded-xl text-xs font-bold shadow-xs transition-colors min-h-[38px] cursor-pointer"
              >
                <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                  picture_as_pdf
                </span>
                {descargandoReceta ? 'Generando PDF...' : 'Descargar Receta PDF (QR)'}
              </button>
              <button
                type="button"
                onClick={() => setUltimaConsultaEmitida(null)}
                aria-label="Cerrar aviso de receta"
                className="p-1.5 text-emerald-700 hover:bg-emerald-100 rounded-lg cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
          </div>
        )}

        {/* Tabla Accesible de la Cola de Pacientes */}
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-sm border-collapse">
            <caption className="sr-only">Cola de espera y triaje de pacientes para el día de hoy</caption>
            <thead className="bg-slate-100/80 text-xs font-bold uppercase tracking-wider text-slate-700 border-b border-slate-200">
              <tr>
                <th scope="col" className="py-3 px-4">Orden de Atención</th>
                <th scope="col" className="py-3 px-4">Paciente</th>
                <th scope="col" className="py-3 px-4">Horario</th>
                <th scope="col" className="py-3 px-4">Nivel de Prioridad</th>
                <th scope="col" className="py-3 px-4">Motivo de Consulta</th>
                <th scope="col" className="py-3 px-4 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loadingCola ? (
                <TableSkeletonRows rows={3} columns={6} />
              ) : colaTriaje.length === 0 ? (
                <tr>
                  <td colSpan="6" className="py-10 text-center text-xs text-slate-500">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <span className="material-symbols-outlined text-3xl text-slate-400">check_box</span>
                      <p className="font-semibold text-slate-700">
                        No hay pacientes pendientes en espera para este médico hoy.
                      </p>
                      <p className="text-slate-500 text-[11px]">
                        Todos los pacientes del turno han sido atendidos o aún no registran llegada.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                colaTriaje.map((c, index) => (
                  <tr
                    key={c.id}
                    className={`transition-colors ${
                      index === 0 ? 'bg-sky-50/70 hover:bg-sky-50 font-medium' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-3.5 px-4 font-bold text-xs text-[#006591]">
                      {index === 0 ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-sky-100 text-[#006591] font-extrabold text-[11px]">
                          <span className="material-symbols-outlined text-[13px]" aria-hidden="true">star</span>
                          Siguiente
                        </span>
                      ) : (
                        <span className="tabular-nums">#{index + 1}</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-bold text-slate-900">{c.pacienteNombre}</td>
                    <td className="py-3.5 px-4 text-xs font-medium text-slate-600 tabular-nums">
                      {new Date(c.fechaHora).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          c.prioridad === 'URGENTE'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-sky-100 text-[#006591]'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            c.prioridad === 'URGENTE' ? 'bg-rose-600' : 'bg-[#006591]'
                          }`}
                          aria-hidden="true"
                        />
                        {c.prioridad}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 max-w-[260px] truncate" title={c.motivoConsulta}>
                      {c.motivoConsulta}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => abrirFichaAtencion(c)}
                        aria-label={`Atender consulta de ${c.pacienteNombre}`}
                        className="px-3.5 py-1.5 text-xs bg-[#006591] text-white hover:bg-[#004d70] rounded-xl font-bold transition-all shadow-2xs min-h-[36px] cursor-pointer"
                      >
                        Atender
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Actividad Reciente (resumen con enlace directo a la agenda completa) */}
      <section aria-labelledby="actividad-citas-heading" className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-6 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 id="actividad-citas-heading" className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <span className="material-symbols-outlined text-[#006591]">history</span>
              Actividad Reciente de Citas
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Últimos {actividadReciente.length} movimientos registrados de un total de {citas.length} citas.
            </p>
          </div>
          <Link
            to="/appointments"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#006591] hover:text-[#004d70] px-3.5 py-2 bg-sky-50 hover:bg-sky-100 rounded-xl transition-colors self-start"
          >
            <span>Ver todas las citas</span>
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_forward</span>
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm border-collapse">
            <caption className="sr-only">Últimas citas registradas en el sistema</caption>
            <thead className="bg-slate-100/80 text-xs font-bold uppercase tracking-wider text-slate-700 border-b border-slate-200">
              <tr>
                <th scope="col" className="py-3 px-4">ID</th>
                <th scope="col" className="py-3 px-4">Paciente</th>
                <th scope="col" className="py-3 px-4">Médico</th>
                <th scope="col" className="py-3 px-4">Fecha y Hora</th>
                <th scope="col" className="py-3 px-4">Prioridad</th>
                <th scope="col" className="py-3 px-4">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading ? (
                <TableSkeletonRows rows={4} columns={6} />
              ) : actividadReciente.length === 0 ? (
                <tr>
                  <td colSpan="6" className="py-8 text-center text-xs text-slate-500">
                    No hay citas registradas actualmente.
                  </td>
                </tr>
              ) : (
                actividadReciente.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3.5 px-4 font-mono font-bold text-xs text-slate-500 tabular-nums">#{c.id}</td>
                    <td className="py-3.5 px-4 font-bold text-slate-900">{c.pacienteNombre}</td>
                    <td className="py-3.5 px-4 text-xs font-medium text-slate-700">{c.medicoNombre}</td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 tabular-nums">
                      {new Date(c.fechaHora).toLocaleString('es-PE', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          c.prioridad === 'URGENTE'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-sky-100 text-[#006591]'
                        }`}
                      >
                        {c.prioridad}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          c.estado === 'COMPLETADA' || c.estado === 'ATENDIDA'
                            ? 'bg-emerald-100 text-emerald-800'
                            : c.estado === 'CONFIRMADA'
                            ? 'bg-sky-100 text-[#006591]'
                            : c.estado === 'CANCELADA'
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {c.estado}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
