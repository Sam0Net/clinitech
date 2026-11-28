import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api';
import Modal from '../components/Modal';
import ConfirmDialog from '../components/ConfirmDialog';
import PatientCombobox from '../components/PatientCombobox';
import { SkeletonBlock, TableSkeletonRows } from '../components/Skeleton';
import { useToast } from '../components/ToastProvider';
import {
  combineLocalDateAndTime,
  getLocalIsoDate,
  getYesterdayLocalIsoDate,
} from '../utils/dates';
import { sanitizeDigits, validateFields, validatePatientField } from '../utils/validation';

const QUICK_PATIENT_FIELDS = ['dni', 'nombres', 'apellidos', 'fechaNacimiento', 'telefono', 'correo'];

function renderEstadoBadge(estado) {
  if (estado === 'COMPLETADA' || estado === 'ATENDIDA') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
        <span className="material-symbols-outlined text-[13px]">check_circle</span>
        Atendida
      </span>
    );
  }
  if (estado === 'CONFIRMADA') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-100 text-[#006591] border border-sky-200">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
        Confirmada (En sala)
      </span>
    );
  }
  if (estado === 'REPROGRAMADA') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-cyan-100 text-cyan-900 border border-cyan-200">
        <span className="material-symbols-outlined text-[13px]">update</span>
        Reprogramada
      </span>
    );
  }
  if (estado === 'CANCELADA') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-700 border border-rose-200">
        <span className="material-symbols-outlined text-[13px]">cancel</span>
        Cancelada
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
      <span className="material-symbols-outlined text-[13px]">hourglass_empty</span>
      Pendiente
    </span>
  );
}

export default function Appointments() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialPacienteId = searchParams.get('pacienteId') || '';
  const initialEspecialidadId = searchParams.get('especialidadId') || '';
  const initialMedicoId = searchParams.get('medicoId') || '';
  const initialMotivo = searchParams.get('motivo') || '';
  const vieneDeAsistenteIA = searchParams.get('origen') === 'ia';

  const [citas, setCitas] = useState([]);
  const [especialidades, setEspecialidades] = useState([]);
  const [medicos, setMedicos] = useState([]);
  const [pacientes, setPacientes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showNuevoPaciente, setShowNuevoPaciente] = useState(false);
  const [guardandoCita, setGuardandoCita] = useState(false);

  const user = JSON.parse(localStorage.getItem('clinitech_user') || '{}');
  const role = user.role || '';
  const isPaciente = role === 'PACIENTE';
  const isMedico = role === 'MEDICO';
  const isRecepcionista = role === 'RECEPCIONISTA';
  const isAdmin = role === 'ADMIN';

  // Médicos solo visualizan su agenda; no agendan ni ejecutan acciones de ventanilla
  const puedeAgendar = isAdmin || isRecepcionista || isPaciente;
  const puedeRegistrarPaciente = isAdmin || isRecepcionista;
  const puedeCambiarPrioridad = isAdmin || isRecepcionista;
  const puedeGestionarVentanilla = isAdmin || isRecepcionista;
  const puedeModificarCita = isAdmin || isRecepcionista || isPaciente;

  // Para pacientes o cuando viene ?pacienteId o ?especialidadId desde Historial/Asistente IA, abrir el agendador por defecto
  const [showFormAgendar, setShowFormAgendar] = useState(
    () => isPaciente || Boolean(initialPacienteId) || Boolean(initialEspecialidadId)
  );

  // Filtro por especialidad (preseleccionable desde el Asistente IA)
  const [especialidadFiltro, setEspecialidadFiltro] = useState(initialEspecialidadId);

  // Formulario nueva cita
  const [form, setForm] = useState({
    pacienteId: initialPacienteId,
    medicoId: initialMedicoId,
    fecha: '',
    hora: '',
    prioridad: 'NORMAL',
    motivoConsulta: initialMotivo,
  });

  // Horarios disponibles consultados desde el backend
  const [slotsDisponibles, setSlotsDisponibles] = useState([]);
  const [loadingSlots, setLoadingSlots] = useState(false);

  // Formulario nuevo paciente (para admisión)
  const [pacienteForm, setPacienteForm] = useState({
    dni: '',
    nombres: '',
    apellidos: '',
    fechaNacimiento: '',
    telefono: '',
    correo: '',
    direccion: '',
    alergias: '',
    historialMedico: '',
  });
  const [pacienteErrors, setPacienteErrors] = useState({});
  const maxBirthDate = getYesterdayLocalIsoDate();

  // Filtros de listado para Ventanilla y búsqueda rápida
  const [filtroTexto, setFiltroTexto] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('TODAS');
  const [filtroFecha, setFiltroFecha] = useState('TODAS'); // 'TODAS' | 'HOY' | 'FUTURAS'

  // Confirmación de cancelación de cita
  const [citaParaCancelar, setCitaParaCancelar] = useState(null);
  const [cancelandoCita, setCancelandoCita] = useState(false);

  // Hora manual fallback (HH:mm en hora local cuando no hay slots precalculados)
  const [horaManual, setHoraManual] = useState('');

  // Modal de Reprogramación de Citas
  const [showReprogramarModal, setShowReprogramarModal] = useState(false);
  const [citaParaReprogramar, setCitaParaReprogramar] = useState(null);
  const [reprogFecha, setReprogFecha] = useState('');
  const [reprogHora, setReprogHora] = useState('');
  const [slotsReprog, setSlotsReprog] = useState([]);
  const [loadingSlotsReprog, setLoadingSlotsReprog] = useState(false);
  const [guardandoReprog, setGuardandoReprog] = useState(false);
  const [reprogError, setReprogError] = useState('');

  const cargarDatos = async () => {
    try {
      setLoading(true);
      setError('');
      const [citasData, medicosData, espData, pacientesData] = await Promise.all([
        api('/api/citas'),
        api('/api/medicos'),
        api('/api/especialidades'),
        isPaciente
          ? Promise.resolve([])
          : api('/api/pacientes/arbol/en-orden').catch(() => api('/api/pacientes').then((p) => p?.content || [])),
      ]);
      setCitas(Array.isArray(citasData) ? citasData : (citasData?.content || []));
      setMedicos(Array.isArray(medicosData) ? medicosData : (medicosData?.content || []));
      setEspecialidades(Array.isArray(espData) ? espData : (espData?.content || []));
      setPacientes(Array.isArray(pacientesData) ? pacientesData : (pacientesData?.content || []));
    } catch (err) {
      setError(err.message || 'Error al cargar información de citas.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    cargarDatos();
  }, []);

  const consultarDisponibilidad = async (idMed, fch) => {
    if (!idMed || !fch) {
      setSlotsDisponibles([]);
      return;
    }
    setLoadingSlots(true);
    try {
      const slots = await api(`/api/citas/disponibilidad?medicoId=${idMed}&fecha=${fch}`);
      setSlotsDisponibles(Array.isArray(slots) ? slots : []);
    } catch {
      setSlotsDisponibles([]);
    } finally {
      setLoadingSlots(false);
    }
  };

  const handleMedicoChange = (id) => {
    setForm((prev) => ({ ...prev, medicoId: id, hora: '' }));
    setHoraManual('');
    if (form.fecha) consultarDisponibilidad(id, form.fecha);
  };

  const handleFechaChange = (f) => {
    setForm((prev) => ({ ...prev, fecha: f, hora: '' }));
    setHoraManual('');
    if (form.medicoId) consultarDisponibilidad(form.medicoId, f);
  };

  const handlePacienteFieldChange = (field, rawValue) => {
    let value = rawValue;
    if (field === 'dni') value = sanitizeDigits(rawValue, 8);
    if (field === 'telefono') value = sanitizeDigits(rawValue, 9);
    setPacienteForm((prev) => ({ ...prev, [field]: value }));
    if (pacienteErrors[field]) {
      const nextErr = validatePatientField(field, value);
      setPacienteErrors((prev) => ({ ...prev, [field]: nextErr || undefined }));
    }
  };

  const medicosFiltrados = especialidadFiltro
    ? medicos.filter((m) => m.especialidad?.id === Number(especialidadFiltro))
    : medicos;

  const handleCambiarPrioridad = async (id, prioridadActual) => {
    const nuevaPrioridad = prioridadActual === 'URGENTE' ? 'NORMAL' : 'URGENTE';
    setError('');
    setSuccess('');
    try {
      await api(`/api/citas/${id}/prioridad`, {
        method: 'PATCH',
        body: { prioridad: nuevaPrioridad },
      });
      const msg = `Prioridad de la cita #${id} actualizada a ${nuevaPrioridad === 'URGENTE' ? 'Urgente' : 'Normal'}.`;
      setSuccess(msg);
      toast.success(msg);
      setCitas((prev) =>
        prev.map((c) => (c.id === id ? { ...c, prioridad: nuevaPrioridad } : c))
      );
    } catch (err) {
      const msg = err.message || 'Error al cambiar la prioridad de la cita.';
      setError(msg);
      toast.error(msg);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!isPaciente && !form.pacienteId) {
      const msg = 'Selecciona un paciente registrado antes de agendar la cita.';
      setError(msg);
      toast.error(msg);
      return;
    }
    if (!form.medicoId || !form.fecha) {
      const msg = 'Selecciona un médico y la fecha de atención.';
      setError(msg);
      toast.error(msg);
      return;
    }
    if (slotsDisponibles.length > 0 && !form.hora) {
      const msg = 'Selecciona uno de los horarios disponibles del médico.';
      setError(msg);
      toast.error(msg);
      return;
    }
    if (slotsDisponibles.length === 0 && !horaManual) {
      const msg = 'Indica la hora de atención para registrar la cita.';
      setError(msg);
      toast.error(msg);
      return;
    }
    if (!form.motivoConsulta.trim()) {
      const msg = 'Describe brevemente el motivo de la consulta.';
      setError(msg);
      toast.error(msg);
      return;
    }

    setGuardandoCita(true);
    try {
      const fechaHoraISO =
        slotsDisponibles.length > 0
          ? new Date(form.hora).toISOString()
          : combineLocalDateAndTime(form.fecha, horaManual || '09:00');
      const payload = {
        pacienteId: isPaciente ? null : (form.pacienteId ? Number(form.pacienteId) : null),
        medicoId: Number(form.medicoId),
        fechaHora: fechaHoraISO,
        prioridad: isPaciente ? 'NORMAL' : (form.prioridad || 'NORMAL'),
        motivoConsulta: form.motivoConsulta.trim(),
      };
      await api('/api/citas', { method: 'POST', body: payload });
      const msg = 'Cita médica programada y confirmada exitosamente.';
      setSuccess(msg);
      toast.success(msg);
      setForm({ pacienteId: '', medicoId: '', fecha: '', hora: '', prioridad: 'NORMAL', motivoConsulta: '' });
      setEspecialidadFiltro('');
      setHoraManual('');
      setSlotsDisponibles([]);
      if (
        searchParams.get('pacienteId') ||
        searchParams.get('especialidadId') ||
        searchParams.get('medicoId') ||
        searchParams.get('origen')
      ) {
        setSearchParams({}, { replace: true });
      }
      if (!isPaciente) {
        setShowFormAgendar(false);
      }
      cargarDatos();
    } catch (err) {
      const msg = err.message || 'Error al programar la cita.';
      setError(msg);
      toast.error(msg);
    } finally {
      setGuardandoCita(false);
    }
  };

  const handleCrearPaciente = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    const errors = validateFields(pacienteForm, QUICK_PATIENT_FIELDS);
    if (Object.keys(errors).length > 0) {
      setPacienteErrors(errors);
      return;
    }

    setPacienteErrors({});
    try {
      const nuevo = await api('/api/pacientes', {
        method: 'POST',
        body: {
          ...pacienteForm,
          dni: pacienteForm.dni.trim(),
          nombres: pacienteForm.nombres.trim(),
          apellidos: pacienteForm.apellidos.trim(),
          telefono: pacienteForm.telefono.trim(),
          correo: pacienteForm.correo.trim().toLowerCase(),
        },
      });
      const msg = `Paciente ${nuevo.nombres} ${nuevo.apellidos} registrado y admitido exitosamente.`;
      setSuccess(msg);
      toast.success(msg);
      setShowNuevoPaciente(false);
      setPacienteForm({
        dni: '',
        nombres: '',
        apellidos: '',
        fechaNacimiento: '',
        telefono: '',
        correo: '',
        direccion: '',
        alergias: '',
        historialMedico: '',
      });
      await cargarDatos();
      setForm((prev) => ({ ...prev, pacienteId: nuevo.id }));
    } catch (err) {
      if (err.fields && Object.keys(err.fields).length > 0) {
        setPacienteErrors(err.fields);
      }
      const msg = err.message || 'Error al registrar paciente.';
      setError(msg);
      toast.error(msg);
    }
  };

  const handleConfirmarCancelacion = async () => {
    if (!citaParaCancelar) return;
    setCancelandoCita(true);
    try {
      await api(`/api/citas/${citaParaCancelar.id}/estado`, {
        method: 'PATCH',
        body: { estado: 'CANCELADA' },
      });
      const msg = `Cita #${citaParaCancelar.id} cancelada correctamente.`;
      setSuccess(msg);
      toast.success(msg);
      setCitaParaCancelar(null);
      cargarDatos();
    } catch (err) {
      const msg = err.message || 'Error al cancelar la cita.';
      setError(msg);
      toast.error(msg);
    } finally {
      setCancelandoCita(false);
    }
  };

  const handleConfirmarLlegada = async (id, pacienteNombre) => {
    try {
      await api(`/api/citas/${id}/estado`, {
        method: 'PATCH',
        body: { estado: 'CONFIRMADA' },
      });
      const msg = `Check-in confirmado para ${pacienteNombre}. Ingresó a sala de espera.`;
      setSuccess(msg);
      toast.success(msg);
      cargarDatos();
    } catch (err) {
      const msg = err.message || 'Error al confirmar llegada del paciente.';
      setError(msg);
      toast.error(msg);
    }
  };

  const abrirModalReprogramar = (cita) => {
    setCitaParaReprogramar(cita);
    setReprogFecha('');
    setReprogHora('');
    setSlotsReprog([]);
    setReprogError('');
    setShowReprogramarModal(true);
  };

  const handleReprogFechaChange = async (fecha) => {
    setReprogFecha(fecha);
    setReprogHora('');
    setReprogError('');
    if (!citaParaReprogramar?.medicoId || !fecha) {
      setSlotsReprog([]);
      return;
    }
    setLoadingSlotsReprog(true);
    try {
      const slots = await api(`/api/citas/disponibilidad?medicoId=${citaParaReprogramar.medicoId}&fecha=${fecha}`);
      setSlotsReprog(Array.isArray(slots) ? slots : []);
    } catch {
      setSlotsReprog([]);
      setReprogError('No se pudieron consultar los horarios disponibles para esta fecha.');
    } finally {
      setLoadingSlotsReprog(false);
    }
  };

  const handleConfirmarReprogramacion = async (e) => {
    e.preventDefault();
    if (!citaParaReprogramar) return;
    if (!reprogFecha || !reprogHora) {
      setReprogError('Debes seleccionar una nueva fecha y un horario disponible.');
      return;
    }
    setGuardandoReprog(true);
    setReprogError('');
    try {
      const nuevaFechaHora = new Date(reprogHora).toISOString();
      await api(`/api/citas/${citaParaReprogramar.id}/reprogramar`, {
        method: 'PATCH',
        body: { fechaHora: nuevaFechaHora },
      });
      const msg = `Cita #${citaParaReprogramar.id} reprogramada con éxito.`;
      setSuccess(msg);
      toast.success(msg);
      setShowReprogramarModal(false);
      setCitaParaReprogramar(null);
      cargarDatos();
    } catch (err) {
      setReprogError(err.message || 'Error al reprogramar la cita. Verifica que el horario esté libre.');
    } finally {
      setGuardandoReprog(false);
    }
  };

  const hoyStr = getLocalIsoDate();

  const citasFiltradas = citas.filter((c) => {
    if (filtroTexto.trim()) {
      const q = filtroTexto.toLowerCase().trim();
      const pacDni = pacientes.find((p) => p.id === c.pacienteId)?.dni || '';
      const matchPac = (c.pacienteNombre || '').toLowerCase().includes(q);
      const matchMed = (c.medicoNombre || '').toLowerCase().includes(q);
      const matchDni = pacDni.toLowerCase().includes(q);
      const matchId = String(c.id).includes(q);
      if (!matchPac && !matchMed && !matchDni && !matchId) return false;
    }

    if (filtroEstado !== 'TODAS' && c.estado !== filtroEstado) {
      return false;
    }

    if (filtroFecha === 'HOY') {
      const fCita = c.fechaHora ? getLocalIsoDate(c.fechaHora) : '';
      if (fCita !== hoyStr) return false;
    } else if (filtroFecha === 'FUTURAS') {
      const fCita = c.fechaHora ? getLocalIsoDate(c.fechaHora) : '';
      if (fCita < hoyStr) return false;
    }

    return true;
  });

  return (
    <div className="space-y-8 animate-in fade-in duration-200">
      {/* Encabezado Principal */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            {isPaciente ? 'Reservar Cita Médica' : isMedico ? 'Mi Agenda de Consultas' : 'Gestión y Programación de Citas'}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {isPaciente
              ? 'Elige tu especialidad médica de interés, médico tratante y horario disponible.'
              : isMedico
              ? 'Consulta las citas programadas de tus pacientes y gestiona su atención clínica.'
              : 'Administra la agenda médica hospitalaria y programa citas para los pacientes.'}
          </p>
        </div>

        {(puedeRegistrarPaciente || puedeAgendar) && (
          <div className="flex flex-wrap items-center gap-2.5 self-start">
            {puedeRegistrarPaciente && (
              <button
                type="button"
                onClick={() => {
                  setShowNuevoPaciente((prev) => !prev);
                  if (!showNuevoPaciente) setShowFormAgendar(false);
                }}
                aria-expanded={showNuevoPaciente}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-300 text-slate-700 hover:border-[#006591] hover:text-[#006591] font-bold text-xs rounded-xl shadow-2xs transition-all min-h-[44px] cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">person_add</span>
                {showNuevoPaciente ? 'Ocultar Registro' : 'Nuevo Paciente'}
              </button>
            )}

            {puedeAgendar && (
              <button
                type="button"
                onClick={() => {
                  setShowFormAgendar((prev) => !prev);
                  if (!showFormAgendar) setShowNuevoPaciente(false);
                }}
                aria-expanded={showFormAgendar}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#006591] hover:bg-[#004d70] text-white font-bold text-xs rounded-xl shadow-sm transition-all min-h-[44px] cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">
                  {showFormAgendar ? 'expand_less' : 'calendar_add_on'}
                </span>
                {showFormAgendar
                  ? 'Ocultar Formulario'
                  : isPaciente
                  ? 'Reservar Cita'
                  : 'Nueva Cita'}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Alertas Accesibles */}
      {error && (
        <div role="alert" aria-live="polite" className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-3 shadow-xs">
          <span className="material-symbols-outlined text-rose-600 text-[20px] shrink-0 mt-0.5" aria-hidden="true">
            error
          </span>
          <div className="text-xs text-rose-800 font-medium">{error}</div>
        </div>
      )}

      {success && (
        <div role="alert" aria-live="polite" className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-3 shadow-xs">
          <span className="material-symbols-outlined text-emerald-600 text-[20px] shrink-0 mt-0.5" aria-hidden="true">
            check_circle
          </span>
          <div className="text-xs text-emerald-800 font-medium">{success}</div>
        </div>
      )}

      {/* Formulario colapsable para registro rápido de paciente (Solo Admisión / Recepción / Admin) */}
      {puedeRegistrarPaciente && showNuevoPaciente && (
        <section
          aria-labelledby="registro-paciente-title"
          className="bg-slate-50/90 border border-slate-300 rounded-2xl p-6 space-y-4 shadow-xs"
        >
          <div className="flex items-center gap-2 text-[#006591] pb-2 border-b border-slate-200">
            <span className="material-symbols-outlined text-[24px]">badge</span>
            <h2 id="registro-paciente-title" className="text-sm font-bold tracking-tight">
              Registrar Nuevo Paciente en el Sistema
            </h2>
          </div>

          <form noValidate onSubmit={handleCrearPaciente} className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label htmlFor="pac-dni" className="text-xs font-bold text-slate-700 block mb-1">
                DNI (8 dígitos) <span className="text-rose-600" aria-hidden="true">*</span>
              </label>
              <input
                id="pac-dni"
                type="text"
                inputMode="numeric"
                required
                maxLength={8}
                aria-invalid={Boolean(pacienteErrors.dni)}
                placeholder="12345678"
                value={pacienteForm.dni}
                onChange={(e) => handlePacienteFieldChange('dni', e.target.value)}
                className={`w-full px-3 py-2 border rounded-xl text-xs bg-white text-slate-900 font-mono outline-none ${
                  pacienteErrors.dni
                    ? 'border-rose-500 focus:border-rose-600 focus:ring-2 focus:ring-rose-500/20'
                    : 'border-slate-300 focus:border-[#006591] focus:ring-2 focus:ring-[#006591]/20'
                }`}
              />
              {pacienteErrors.dni && <p role="alert" className="mt-1 text-[11px] text-rose-600 font-semibold">{pacienteErrors.dni}</p>}
            </div>

            <div>
              <label htmlFor="pac-nombres" className="text-xs font-bold text-slate-700 block mb-1">
                Nombres <span className="text-rose-600" aria-hidden="true">*</span>
              </label>
              <input
                id="pac-nombres"
                type="text"
                required
                maxLength={100}
                aria-invalid={Boolean(pacienteErrors.nombres)}
                placeholder="Nombres completos"
                value={pacienteForm.nombres}
                onChange={(e) => handlePacienteFieldChange('nombres', e.target.value)}
                className={`w-full px-3 py-2 border rounded-xl text-xs bg-white text-slate-900 outline-none ${
                  pacienteErrors.nombres
                    ? 'border-rose-500 focus:border-rose-600 focus:ring-2 focus:ring-rose-500/20'
                    : 'border-slate-300 focus:border-[#006591] focus:ring-2 focus:ring-[#006591]/20'
                }`}
              />
              {pacienteErrors.nombres && <p role="alert" className="mt-1 text-[11px] text-rose-600 font-semibold">{pacienteErrors.nombres}</p>}
            </div>

            <div>
              <label htmlFor="pac-apellidos" className="text-xs font-bold text-slate-700 block mb-1">
                Apellidos <span className="text-rose-600" aria-hidden="true">*</span>
              </label>
              <input
                id="pac-apellidos"
                type="text"
                required
                maxLength={100}
                aria-invalid={Boolean(pacienteErrors.apellidos)}
                placeholder="Apellidos paterno y materno"
                value={pacienteForm.apellidos}
                onChange={(e) => handlePacienteFieldChange('apellidos', e.target.value)}
                className={`w-full px-3 py-2 border rounded-xl text-xs bg-white text-slate-900 outline-none ${
                  pacienteErrors.apellidos
                    ? 'border-rose-500 focus:border-rose-600 focus:ring-2 focus:ring-rose-500/20'
                    : 'border-slate-300 focus:border-[#006591] focus:ring-2 focus:ring-[#006591]/20'
                }`}
              />
              {pacienteErrors.apellidos && <p role="alert" className="mt-1 text-[11px] text-rose-600 font-semibold">{pacienteErrors.apellidos}</p>}
            </div>

            <div>
              <label htmlFor="pac-fnac" className="text-xs font-bold text-slate-700 block mb-1">
                Fecha de Nacimiento <span className="text-rose-600" aria-hidden="true">*</span>
              </label>
              <input
                id="pac-fnac"
                type="date"
                required
                max={maxBirthDate}
                aria-invalid={Boolean(pacienteErrors.fechaNacimiento)}
                value={pacienteForm.fechaNacimiento}
                onChange={(e) => handlePacienteFieldChange('fechaNacimiento', e.target.value)}
                className={`w-full px-3 py-2 border rounded-xl text-xs bg-white text-slate-900 outline-none ${
                  pacienteErrors.fechaNacimiento
                    ? 'border-rose-500 focus:border-rose-600 focus:ring-2 focus:ring-rose-500/20'
                    : 'border-slate-300 focus:border-[#006591] focus:ring-2 focus:ring-[#006591]/20'
                }`}
              />
              {pacienteErrors.fechaNacimiento && <p role="alert" className="mt-1 text-[11px] text-rose-600 font-semibold">{pacienteErrors.fechaNacimiento}</p>}
            </div>

            <div>
              <label htmlFor="pac-tel" className="text-xs font-bold text-slate-700 block mb-1">
                Teléfono de Contacto (9 dígitos) <span className="text-rose-600" aria-hidden="true">*</span>
              </label>
              <input
                id="pac-tel"
                type="tel"
                inputMode="numeric"
                required
                maxLength={9}
                aria-invalid={Boolean(pacienteErrors.telefono)}
                placeholder="987654321"
                value={pacienteForm.telefono}
                onChange={(e) => handlePacienteFieldChange('telefono', e.target.value)}
                className={`w-full px-3 py-2 border rounded-xl text-xs bg-white text-slate-900 font-mono outline-none ${
                  pacienteErrors.telefono
                    ? 'border-rose-500 focus:border-rose-600 focus:ring-2 focus:ring-rose-500/20'
                    : 'border-slate-300 focus:border-[#006591] focus:ring-2 focus:ring-[#006591]/20'
                }`}
              />
              {pacienteErrors.telefono && <p role="alert" className="mt-1 text-[11px] text-rose-600 font-semibold">{pacienteErrors.telefono}</p>}
            </div>

            <div>
              <label htmlFor="pac-correo" className="text-xs font-bold text-slate-700 block mb-1">
                Correo Electrónico <span className="text-rose-600" aria-hidden="true">*</span>
              </label>
              <input
                id="pac-correo"
                type="email"
                required
                maxLength={100}
                aria-invalid={Boolean(pacienteErrors.correo)}
                placeholder="paciente@correo.com"
                value={pacienteForm.correo}
                onChange={(e) => handlePacienteFieldChange('correo', e.target.value)}
                className={`w-full px-3 py-2 border rounded-xl text-xs bg-white text-slate-900 outline-none ${
                  pacienteErrors.correo
                    ? 'border-rose-500 focus:border-rose-600 focus:ring-2 focus:ring-rose-500/20'
                    : 'border-slate-300 focus:border-[#006591] focus:ring-2 focus:ring-[#006591]/20'
                }`}
              />
              {pacienteErrors.correo && <p role="alert" className="mt-1 text-[11px] text-rose-600 font-semibold">{pacienteErrors.correo}</p>}
            </div>

            <div className="md:col-span-3 flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowNuevoPaciente(false)}
                className="px-4 py-2 border border-slate-300 text-slate-700 rounded-xl text-xs font-semibold hover:bg-slate-100 min-h-[40px]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="bg-[#006591] text-white px-5 py-2 rounded-xl text-xs font-bold hover:bg-[#004d70] shadow-sm min-h-[40px]"
              >
                Guardar y Registrar Paciente
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Formulario de Agendamiento de Citas */}
      {puedeAgendar && showFormAgendar && (
        <section aria-labelledby="form-agendar-heading" className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-6 animate-in fade-in">
        <div className="pb-4 border-b border-slate-200 flex items-start justify-between gap-3">
          <div>
            <h2 id="form-agendar-heading" className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <span className="material-symbols-outlined text-[#006591]">calendar_add_on</span>
              {isPaciente ? 'Reservar Cita Médica' : 'Agendar Nueva Cita'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Selecciona especialista, fecha y uno de los horarios libres disponibles.
            </p>
          </div>
          {!isPaciente && (
            <button
              type="button"
              onClick={() => setShowFormAgendar(false)}
              aria-label="Cerrar panel de nueva cita"
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[20px]">close</span>
            </button>
          )}
        </div>

        <form noValidate onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {vieneDeAsistenteIA && (
            <div className="md:col-span-2 lg:col-span-3 p-3.5 rounded-xl bg-[#f0f9ff] border border-sky-200 flex items-center justify-between gap-3 text-xs text-[#004d70]">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[18px] text-[#006591]" aria-hidden="true">
                  psychology
                </span>
                <span>
                  <strong>Sugerencia aplicada desde el Asistente IA:</strong> especialidad y motivo de consulta prellenados. Puedes ajustarlos libremente.
                </span>
              </div>
            </div>
          )}
          {!isPaciente && (
            <div>
              <label htmlFor="select-paciente-cita" className="text-xs font-bold text-slate-700 block mb-1">
                Paciente <span className="text-rose-600" aria-hidden="true">*</span>
              </label>
              <PatientCombobox
                id="select-paciente-cita"
                pacientes={pacientes}
                value={form.pacienteId}
                required
                onChange={(pacienteId) => setForm((prev) => ({ ...prev, pacienteId }))}
              />
            </div>
          )}

          <div>
            <label htmlFor="select-filtro-esp" className="text-xs font-bold text-slate-700 block mb-1">
              Filtrar Especialidad
            </label>
            <select
              id="select-filtro-esp"
              value={especialidadFiltro}
              onChange={(e) => {
                setEspecialidadFiltro(e.target.value);
                setForm((prev) => ({ ...prev, medicoId: '', hora: '' }));
                setSlotsDisponibles([]);
              }}
              className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm bg-white text-slate-900 focus:border-[#006591] focus:ring-2 focus:ring-[#006591]/20 outline-none"
            >
              <option value="">Todas las especialidades</option>
              {especialidades.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nombre}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="select-medico-cita" className="text-xs font-bold text-slate-700 block mb-1">
              Médico Tratante <span className="text-rose-600" aria-hidden="true">*</span>
            </label>
            <select
              id="select-medico-cita"
              required
              value={form.medicoId}
              onChange={(e) => handleMedicoChange(e.target.value)}
              className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm bg-white text-slate-900 focus:border-[#006591] focus:ring-2 focus:ring-[#006591]/20 outline-none"
            >
              <option value="">Selecciona médico...</option>
              {medicosFiltrados.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nombreCompleto || `${m.nombres} ${m.apellidos}`} ({m.especialidad?.nombre || 'General'})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="fecha-cita-input" className="text-xs font-bold text-slate-700 block mb-1">
              Fecha de Atención <span className="text-rose-600" aria-hidden="true">*</span>
            </label>
            <input
              id="fecha-cita-input"
              type="date"
              required
              min={hoyStr}
              value={form.fecha}
              onChange={(e) => handleFechaChange(e.target.value)}
              className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm bg-white text-slate-900 focus:border-[#006591] focus:ring-2 focus:ring-[#006591]/20 outline-none"
            />
          </div>

          {/* Solo recepción o administrador pueden asignar prioridad de triaje; el paciente siempre es NORMAL */}
          {!isPaciente && (
            <div>
              <label htmlFor="prioridad-cita-select" className="text-xs font-bold text-slate-700 block mb-1">
                Nivel de Prioridad de Triaje <span className="text-rose-600" aria-hidden="true">*</span>
              </label>
              <select
                id="prioridad-cita-select"
                value={form.prioridad}
                onChange={(e) => setForm({ ...form, prioridad: e.target.value })}
                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm bg-white text-slate-900 focus:border-[#006591] focus:ring-2 focus:ring-[#006591]/20 outline-none"
              >
                <option value="NORMAL">Normal (Consulta de rutina)</option>
                <option value="URGENTE">Urgente (Atención prioritaria en triaje)</option>
              </select>
            </div>
          )}

          {/* Selector visual de Horarios Disponibles (Chips) */}
          <div className="md:col-span-2 lg:col-span-3">
            <span className="text-xs font-bold text-slate-700 block mb-2">
              Horarios Disponibles <span className="text-rose-600" aria-hidden="true">*</span>
            </span>

            {!form.medicoId || !form.fecha ? (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-dashed border-slate-300 text-xs text-slate-500 flex items-center gap-2">
                <span className="material-symbols-outlined text-[18px] text-slate-400" aria-hidden="true">
                  schedule
                </span>
                Selecciona un médico y una fecha para ver los horarios disponibles en tiempo real.
              </div>
            ) : loadingSlots ? (
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <SkeletonBlock key={idx} className="h-9 w-full rounded-xl" />
                ))}
              </div>
            ) : slotsDisponibles.length > 0 ? (
              <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8 gap-2">
                {slotsDisponibles.map((slot) => {
                  const horaTexto = new Date(slot).toLocaleTimeString('es-PE', {
                    hour: '2-digit',
                    minute: '2-digit',
                  });
                  const isSelected = form.hora === slot;
                  return (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, hora: slot }))}
                      aria-pressed={isSelected}
                      className={`px-3 py-2 text-xs font-bold rounded-xl border transition-all cursor-pointer tabular-nums text-center ${
                        isSelected
                          ? 'bg-[#006591] text-white border-[#006591] shadow-xs'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-[#006591]/60 hover:bg-sky-50'
                      }`}
                    >
                      {horaTexto}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-amber-900 font-medium">
                  No se encontraron turnos precalculados para esta fecha. Puedes indicar una hora manualmente o elegir otro día:
                </p>
                <input
                  id="hora-cita-select"
                  type="time"
                  required
                  value={horaManual}
                  onChange={(e) => setHoraManual(e.target.value)}
                  className="px-3 py-2 border border-amber-300 rounded-xl text-xs bg-white text-slate-900 focus:border-[#006591] focus:ring-2 focus:ring-[#006591]/20 outline-none shrink-0"
                />
              </div>
            )}
          </div>

          <div className="md:col-span-2 lg:col-span-3">
            <label htmlFor="motivo-cita-input" className="text-xs font-bold text-slate-700 block mb-1">
              Motivo de la Cita o Síntomas <span className="text-rose-600" aria-hidden="true">*</span>
            </label>
            <input
              id="motivo-cita-input"
              type="text"
              required
              placeholder="Describe brevemente tus síntomas principales o el motivo de la consulta..."
              value={form.motivoConsulta}
              onChange={(e) => setForm({ ...form, motivoConsulta: e.target.value })}
              className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm bg-white text-slate-900 focus:border-[#006591] focus:ring-2 focus:ring-[#006591]/20 outline-none"
            />
          </div>

          <div className="md:col-span-2 lg:col-span-3 flex justify-end pt-2">
            <button
              type="submit"
              disabled={guardandoCita}
              className="bg-[#006591] hover:bg-[#004d70] disabled:opacity-60 text-white px-7 py-3 rounded-xl text-sm font-bold transition-all shadow-sm flex items-center gap-2 min-h-[44px]"
            >
              <span className="material-symbols-outlined text-[20px]">calendar_today</span>
              {guardandoCita ? 'Confirmando...' : 'Confirmar y Agendar Cita'}
            </button>
          </div>
        </form>
      </section>
      )}

      {/* Listado Accesible de Citas Registradas */}
      <section aria-labelledby="listado-citas-heading" className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-6 border-b border-slate-200 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 id="listado-citas-heading" className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <span className="material-symbols-outlined text-[#006591]">calendar_month</span>
                {isPaciente
                  ? 'Mis Citas Agendadas'
                  : isMedico
                  ? 'Mi Agenda de Citas Programadas'
                  : 'Control de Citas y Atención en Ventanilla'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {isPaciente
                  ? 'Gestiona tus citas médicas programadas, solicita reprogramación de fecha o cancela si no podrás asistir.'
                  : isMedico
                  ? 'Visualiza tus citas programadas por fecha, estado o paciente.'
                  : 'Recepción, confirmación de llegada (Check-in en sala), reprogramación y seguimiento de agenda en ventanilla.'}
              </p>
            </div>
            <div className="flex items-center gap-2 self-start">
              <span className="text-xs font-bold text-slate-700 px-3 py-1 bg-slate-100 rounded-full">
                {citasFiltradas.length} de {citas.length} citas
              </span>
            </div>
          </div>

          {/* Barra de Filtros Rápidos */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
            {/* Buscador por DNI o Nombre */}
            <div className="relative sm:col-span-2">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 material-symbols-outlined text-slate-400 text-[18px]" aria-hidden="true">
                search
              </span>
              <input
                type="text"
                value={filtroTexto}
                onChange={(e) => setFiltroTexto(e.target.value)}
                placeholder={
                  isPaciente
                    ? 'Buscar por médico o N° de cita...'
                    : isMedico
                    ? 'Buscar por paciente, DNI o N° de cita...'
                    : 'Buscar por paciente, DNI, médico o N° cita...'
                }
                className="w-full pl-10 pr-9 py-2 border border-slate-300 rounded-xl text-xs bg-white text-slate-900 focus:border-[#006591] focus:ring-2 focus:ring-[#006591]/20 outline-none min-h-[38px]"
              />
              {filtroTexto && (
                <button
                  type="button"
                  onClick={() => setFiltroTexto('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded cursor-pointer"
                  aria-label="Limpiar búsqueda"
                >
                  <span className="material-symbols-outlined text-[16px]">cancel</span>
                </button>
              )}
            </div>

            {/* Filtro por Estado */}
            <div>
              <select
                aria-label="Filtrar por estado de cita"
                value={filtroEstado}
                onChange={(e) => setFiltroEstado(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white text-slate-800 font-medium focus:border-[#006591] focus:ring-2 focus:ring-[#006591]/20 outline-none min-h-[38px]"
              >
                <option value="TODAS">Todos los estados</option>
                <option value="PENDIENTE">Pendientes</option>
                <option value="CONFIRMADA">
                  {isMedico || isPaciente ? 'Confirmadas (En sala)' : 'Confirmadas (Check-in)'}
                </option>
                <option value="REPROGRAMADA">Reprogramadas</option>
                <option value="ATENDIDA">Atendidas</option>
                <option value="CANCELADA">Canceladas</option>
              </select>
            </div>

            {/* Filtro por Fecha */}
            <div>
              <select
                aria-label="Filtrar por fecha de atención"
                value={filtroFecha}
                onChange={(e) => setFiltroFecha(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white text-slate-800 font-medium focus:border-[#006591] focus:ring-2 focus:ring-[#006591]/20 outline-none min-h-[38px]"
              >
                <option value="TODAS">Todas las fechas</option>
                <option value="HOY">Citas de hoy</option>
                <option value="FUTURAS">Citas próximas</option>
              </select>
            </div>
          </div>
        </div>

        {/* Vista móvil en tarjetas */}
        <div className="md:hidden divide-y divide-slate-200">
          {loading ? (
            <div className="p-4 space-y-3">
              {Array.from({ length: 3 }).map((_, idx) => (
                <div key={idx} className="p-4 rounded-xl border border-slate-200 space-y-2.5">
                  <SkeletonBlock className="h-4 w-40" />
                  <SkeletonBlock className="h-3 w-32" />
                  <SkeletonBlock className="h-8 w-full rounded-lg" />
                </div>
              ))}
            </div>
          ) : citasFiltradas.length === 0 ? (
            <div className="py-10 px-4 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
              <span className="material-symbols-outlined text-3xl text-slate-400">event_busy</span>
              <p className="font-semibold text-slate-700">
                {citas.length === 0
                  ? isPaciente
                    ? 'No tienes citas agendadas actualmente.'
                    : 'No hay citas registradas.'
                  : 'No se encontraron citas con los filtros seleccionados.'}
              </p>
              {(filtroTexto || filtroEstado !== 'TODAS' || filtroFecha !== 'TODAS') && (
                <button
                  type="button"
                  onClick={() => {
                    setFiltroTexto('');
                    setFiltroEstado('TODAS');
                    setFiltroFecha('TODAS');
                  }}
                  className="text-xs font-bold text-[#006591] hover:underline cursor-pointer mt-1"
                >
                  Restablecer todos los filtros
                </button>
              )}
            </div>
          ) : (
            citasFiltradas.map((c) => {
              const pacDni = pacientes.find((p) => p.id === c.pacienteId)?.dni;
              const fechaObj = new Date(c.fechaHora);
              const puedeModificar = c.estado !== 'COMPLETADA' && c.estado !== 'ATENDIDA' && c.estado !== 'CANCELADA';
              return (
                <div key={c.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">{c.pacienteNombre}</p>
                      <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                        {pacDni ? `DNI ${pacDni} · ` : ''}Cita #{c.id}
                      </p>
                    </div>
                    {renderEstadoBadge(c.estado)}
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 p-3 rounded-xl border border-slate-100">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">Médico</span>
                      <span className="font-semibold text-slate-800">{c.medicoNombre}</span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">Fecha y hora</span>
                      <span className="font-semibold text-slate-800 tabular-nums">
                        {fechaObj.toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })}
                      </span>
                    </div>
                    <div className="col-span-2">
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">Motivo</span>
                      <span className="text-slate-700">{c.motivoConsulta}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          c.prioridad === 'URGENTE' ? 'bg-rose-100 text-rose-800' : 'bg-sky-100 text-[#006591]'
                        }`}
                      >
                        {c.prioridad}
                      </span>
                      {puedeCambiarPrioridad && puedeModificar && (
                        <button
                          type="button"
                          onClick={() => handleCambiarPrioridad(c.id, c.prioridad)}
                          className="p-1 rounded-md text-slate-500 hover:bg-slate-100 cursor-pointer"
                          aria-label={`Cambiar prioridad de ${c.pacienteNombre}`}
                        >
                          <span className="material-symbols-outlined text-[16px]">swap_horiz</span>
                        </button>
                      )}
                    </div>

                    {puedeModificarCita && (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {puedeGestionarVentanilla && (c.estado === 'PENDIENTE' || c.estado === 'REPROGRAMADA') && (
                          <button
                            type="button"
                            onClick={() => handleConfirmarLlegada(c.id, c.pacienteNombre)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-300 rounded-lg cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[15px]">how_to_reg</span>
                            Check-in
                          </button>
                        )}
                        {puedeModificar && (
                          <>
                            <button
                              type="button"
                              onClick={() => abrirModalReprogramar(c)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-[#006591] bg-sky-50 border border-sky-300 rounded-lg cursor-pointer"
                            >
                              <span className="material-symbols-outlined text-[15px]">edit_calendar</span>
                              Reprogramar
                            </button>
                            <button
                              type="button"
                              onClick={() => setCitaParaCancelar(c)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-rose-700 bg-rose-50 border border-rose-300 rounded-lg cursor-pointer"
                            >
                              <span className="material-symbols-outlined text-[15px]">event_busy</span>
                              Cancelar
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Vista escritorio en tabla */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-sm border-collapse">
            <caption className="sr-only">Listado de citas programadas del paciente o del centro clínico</caption>
            <thead className="bg-slate-100/80 text-xs font-bold uppercase tracking-wider text-slate-700 border-b border-slate-200">
              <tr>
                <th scope="col" className="py-3 px-4">Paciente</th>
                <th scope="col" className="py-3 px-4">Médico</th>
                <th scope="col" className="py-3 px-4">Fecha y Hora</th>
                <th scope="col" className="py-3 px-4">Prioridad</th>
                <th scope="col" className="py-3 px-4">Estado</th>
                <th scope="col" className="py-3 px-4">Motivo</th>
                {puedeModificarCita && (
                  <th scope="col" className="py-3 px-4 text-right">
                    {isPaciente ? 'Acciones' : 'Acciones de Ventanilla'}
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading ? (
                <TableSkeletonRows rows={5} columns={puedeModificarCita ? 7 : 6} />
              ) : citasFiltradas.length === 0 ? (
                <tr>
                  <td colSpan={puedeModificarCita ? 7 : 6} className="py-10 text-center text-xs text-slate-500">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <span className="material-symbols-outlined text-3xl text-slate-400">event_busy</span>
                      <p className="font-semibold text-slate-700">
                        {citas.length === 0
                          ? (isPaciente ? 'No tienes citas agendadas actualmente.' : 'No hay citas registradas en la base de datos.')
                          : 'No se encontraron citas con los filtros seleccionados.'}
                      </p>
                      {(filtroTexto || filtroEstado !== 'TODAS' || filtroFecha !== 'TODAS') && (
                        <button
                          type="button"
                          onClick={() => {
                            setFiltroTexto('');
                            setFiltroEstado('TODAS');
                            setFiltroFecha('TODAS');
                          }}
                          className="text-xs font-bold text-[#006591] hover:underline cursor-pointer mt-1"
                        >
                          Restablecer todos los filtros
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                citasFiltradas.map((c) => {
                  const pacDni = pacientes.find((p) => p.id === c.pacienteId)?.dni;
                  const fechaObj = new Date(c.fechaHora);
                  const puedeModificar = c.estado !== 'COMPLETADA' && c.estado !== 'ATENDIDA' && c.estado !== 'CANCELADA';

                  return (
                    <tr key={c.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3.5 px-4 font-bold text-slate-900">
                        <span className="block leading-tight">{c.pacienteNombre}</span>
                        {pacDni && (
                          <span className="text-[11px] text-slate-500 font-mono font-normal tabular-nums">DNI: {pacDni}</span>
                        )}
                        <span className="text-[10px] text-slate-400 font-mono block tabular-nums">Cita #{c.id}</span>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-medium text-slate-700">{c.medicoNombre}</td>
                      <td className="py-3.5 px-4 text-xs font-semibold text-slate-800 tabular-nums">
                        <div className="flex items-center gap-1.5">
                          <span className="material-symbols-outlined text-[16px] text-slate-400">schedule</span>
                          <span>
                            {fechaObj.toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                              c.prioridad === 'URGENTE' ? 'bg-rose-100 text-rose-800' : 'bg-sky-100 text-[#006591]'
                            }`}
                          >
                            {c.prioridad}
                          </span>
                          {puedeCambiarPrioridad && c.estado !== 'ATENDIDA' && c.estado !== 'COMPLETADA' && c.estado !== 'CANCELADA' && (
                            <button
                              type="button"
                              onClick={() => handleCambiarPrioridad(c.id, c.prioridad)}
                              title={`Cambiar prioridad a ${c.prioridad === 'URGENTE' ? 'NORMAL' : 'URGENTE'}`}
                              className="p-1 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
                              aria-label={`Cambiar prioridad de ${c.pacienteNombre} a ${c.prioridad === 'URGENTE' ? 'NORMAL' : 'URGENTE'}`}
                            >
                              <span className="material-symbols-outlined text-[16px]">swap_horiz</span>
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">{renderEstadoBadge(c.estado)}</td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 max-w-[200px] truncate" title={c.motivoConsulta}>
                        {c.motivoConsulta}
                      </td>
                      {puedeModificarCita && (
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5 flex-wrap">
                            {/* Botón de Check-in (Solo Recepcionista o Admin en citas pendientes o reprogramadas) */}
                            {puedeGestionarVentanilla && (c.estado === 'PENDIENTE' || c.estado === 'REPROGRAMADA') && (
                              <button
                                type="button"
                                onClick={() => handleConfirmarLlegada(c.id, c.pacienteNombre)}
                                title="Marcar llegada del paciente en ventanilla e ingresarlo a sala de espera"
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg transition-colors cursor-pointer min-h-[32px]"
                              >
                                <span className="material-symbols-outlined text-[15px] text-emerald-600">how_to_reg</span>
                                <span>Check-in</span>
                              </button>
                            )}

                            {/* Botón de Reprogramar (Paciente, Recepcionista, Admin) */}
                            {puedeModificar && (
                              <button
                                type="button"
                                onClick={() => abrirModalReprogramar(c)}
                                title="Reprogramar fecha u horario de la cita"
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-[#006591] bg-sky-50 hover:bg-sky-100 border border-sky-300 rounded-lg transition-colors cursor-pointer min-h-[32px]"
                              >
                                <span className="material-symbols-outlined text-[15px]">edit_calendar</span>
                                <span>Reprogramar</span>
                              </button>
                            )}

                            {/* Botón de Cancelar Cita */}
                            {puedeModificar && (
                              <button
                                type="button"
                                onClick={() => setCitaParaCancelar(c)}
                                title="Cancelar cita médica"
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-300 rounded-lg transition-colors cursor-pointer min-h-[32px]"
                              >
                                <span className="material-symbols-outlined text-[15px]">event_busy</span>
                                <span>Cancelar</span>
                              </button>
                            )}

                            {/* Etiqueta informativa cuando ya no es modificable */}
                            {(c.estado === 'COMPLETADA' || c.estado === 'ATENDIDA') && (
                              <span className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1">
                                <span className="material-symbols-outlined text-[15px]">task_alt</span>
                                Atención finalizada
                              </span>
                            )}

                            {c.estado === 'CANCELADA' && (
                              <span className="text-[11px] text-slate-400 italic">
                                Sin acciones
                              </span>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Modal Accesible de Reprogramación de Cita */}
      <Modal
        open={Boolean(showReprogramarModal && citaParaReprogramar)}
        onClose={() => {
          setShowReprogramarModal(false);
          setCitaParaReprogramar(null);
          setReprogError('');
        }}
        title="Reprogramar Cita Médica"
        subtitle={
          citaParaReprogramar
            ? `${citaParaReprogramar.pacienteNombre} · ${citaParaReprogramar.medicoNombre}`
            : ''
        }
        icon="edit_calendar"
        size="lg"
        titleId="modal-reprogramar-title"
      >
        {citaParaReprogramar && (
          <div className="space-y-5">
            {/* Ficha del Horario Actual */}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs flex items-center justify-between gap-2 flex-wrap">
              <span className="text-slate-500 font-medium">Horario actual registrado:</span>
              <span className="font-bold text-slate-800 flex items-center gap-1">
                <span className="material-symbols-outlined text-[15px] text-slate-400">schedule</span>
                {new Date(citaParaReprogramar.fechaHora).toLocaleString('es-PE', {
                  dateStyle: 'long',
                  timeStyle: 'short',
                })}
              </span>
            </div>

            {reprogError && (
              <div role="alert" className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 font-medium">
                {reprogError}
              </div>
            )}

            <form noValidate onSubmit={handleConfirmarReprogramacion} className="space-y-4">
              {/* Selección de Nueva Fecha */}
              <div>
                <label htmlFor="input-nueva-fecha" className="text-xs font-bold text-slate-700 block mb-1">
                  Selecciona la Nueva Fecha <span className="text-rose-600">*</span>
                </label>
                <input
                  id="input-nueva-fecha"
                  type="date"
                  required
                  min={hoyStr}
                  value={reprogFecha}
                  onChange={(e) => handleReprogFechaChange(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm bg-white text-slate-900 focus:border-[#006591] focus:ring-2 focus:ring-[#006591]/20 outline-none"
                />
                <span className="text-[11px] text-slate-500 mt-1 block">
                  Al elegir fecha, se consultarán en tiempo real los turnos libres del médico.
                </span>
              </div>

              {/* Selección de Nuevo Horario Disponible */}
              {reprogFecha && (
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1.5">
                    Horarios Disponibles para esta Fecha <span className="text-rose-600">*</span>
                  </label>

                  {loadingSlotsReprog ? (
                    <div className="p-4 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                      <span className="material-symbols-outlined animate-spin text-[#006591] text-[18px]">progress_activity</span>
                      Consultando disponibilidad del médico...
                    </div>
                  ) : slotsReprog.length === 0 ? (
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900">
                      El médico no cuenta con turnos disponibles en la fecha seleccionada. Por favor selecciona otra fecha.
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-48 overflow-y-auto p-1">
                      {slotsReprog.map((slot) => {
                        const dateSlot = new Date(slot);
                        const horaTexto = dateSlot.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
                        const esSeleccionado = reprogHora === slot;

                        return (
                          <button
                            key={slot}
                            type="button"
                            onClick={() => {
                              setReprogHora(slot);
                              setReprogError('');
                            }}
                            className={`px-3 py-2 text-xs font-bold rounded-xl transition-all border cursor-pointer text-center tabular-nums ${
                              esSeleccionado
                                ? 'bg-[#006591] text-white border-[#006591] shadow-xs'
                                : 'bg-white hover:bg-sky-50 text-slate-700 border-slate-200'
                            }`}
                          >
                            {horaTexto}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Botones de Acción */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setShowReprogramarModal(false);
                    setCitaParaReprogramar(null);
                    setReprogError('');
                  }}
                  className="px-4 py-2.5 text-xs font-bold text-slate-600 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl transition-all cursor-pointer min-h-[40px]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={!reprogHora || guardandoReprog}
                  className="px-5 py-2.5 text-xs font-bold text-white bg-[#006591] hover:bg-[#004d70] disabled:opacity-50 rounded-xl shadow-xs transition-all flex items-center gap-1.5 min-h-[40px] cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px]">check</span>
                  {guardandoReprog ? 'Reprogramando...' : 'Confirmar Nueva Fecha'}
                </button>
              </div>
            </form>
          </div>
        )}
      </Modal>

      {/* Confirmación de Cancelación de Cita */}
      <ConfirmDialog
        open={Boolean(citaParaCancelar)}
        onClose={() => setCitaParaCancelar(null)}
        onConfirm={handleConfirmarCancelacion}
        title="Cancelar Cita Médica"
        subtitle={citaParaCancelar ? `Cita #${citaParaCancelar.id} · ${citaParaCancelar.pacienteNombre}` : ''}
        message={
          citaParaCancelar
            ? `¿Estás seguro de que deseas cancelar la cita de ${citaParaCancelar.pacienteNombre} con ${citaParaCancelar.medicoNombre}? El horario quedará liberado.`
            : ''
        }
        confirmLabel="Sí, cancelar cita"
        variant="danger"
        loading={cancelandoCita}
      />
    </div>
  );
}