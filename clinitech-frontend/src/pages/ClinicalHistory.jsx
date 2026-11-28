import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { TableSkeletonRows } from '../components/Skeleton';
import ProfileAvatar from '../components/ProfileAvatar';
import { useToast } from '../components/ToastProvider';
import { calculateAgeYears, getYesterdayLocalIsoDate } from '../utils/dates';
import { downloadPrescriptionPdf } from '../utils/prescriptionPdf';
import { sanitizeDigits, validateFields, validatePatientField } from '../utils/validation';

const ADMISION_FIELDS = ['dni', 'nombres', 'apellidos', 'fechaNacimiento', 'telefono', 'correo'];

export default function ClinicalHistory() {
  const toast = useToast();
  const user = JSON.parse(localStorage.getItem('clinitech_user') || '{}');
  const role = user.role || '';
  const isPaciente = role === 'PACIENTE';
  const isMedico = role === 'MEDICO';
  const isRecepcionista = role === 'RECEPCIONISTA';
  const isAdmin = role === 'ADMIN';
  const puedeAdmitir = isAdmin || isRecepcionista;

  const [tab, setTab] = useState('buscar'); // 'buscar' | 'directorio'
  const [dni, setDni] = useState('');
  const [paciente, setPaciente] = useState(null);
  const [consultas, setConsultas] = useState([]);
  const [descargandoPdfId, setDescargandoPdfId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Formulario de Admisión de Paciente Nuevo
  const [showAdmision, setShowAdmision] = useState(false);
  const [guardandoAdmision, setGuardandoAdmision] = useState(false);
  const [admisionErrors, setAdmisionErrors] = useState({});
  const [admisionForm, setAdmisionForm] = useState({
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
  const maxBirthDate = getYesterdayLocalIsoDate();

  // Lista de pacientes del directorio general
  const [pacientesDirectorio, setPacientesDirectorio] = useState([]);
  const [loadingDirectorio, setLoadingDirectorio] = useState(false);
  const [filtroDirectorio, setFiltroDirectorio] = useState('');

  const pacientesDirectorioFiltrados = pacientesDirectorio.filter((p) => {
    const q = filtroDirectorio.trim().toLowerCase();
    if (!q) return true;
    const nombre = `${p.nombres || ''} ${p.apellidos || ''}`.toLowerCase();
    return (
      nombre.includes(q) ||
      String(p.dni || '').toLowerCase().includes(q) ||
      String(p.correo || '').toLowerCase().includes(q)
    );
  });

  const handleAdmisionChange = (field, rawValue) => {
    let value = rawValue;
    if (field === 'dni') value = sanitizeDigits(rawValue, 8);
    if (field === 'telefono') value = sanitizeDigits(rawValue, 9);

    setAdmisionForm((prev) => ({ ...prev, [field]: value }));
    if (admisionErrors[field]) {
      const nextErr = validatePatientField(field, value);
      setAdmisionErrors((prev) => ({ ...prev, [field]: nextErr || undefined }));
    }
  };

  const buscarPaciente = async (e) => {
    e?.preventDefault();
    const dniLimpio = sanitizeDigits(dni, 8);
    if (dniLimpio.length !== 8) {
      setError('Ingresa un número de DNI válido de exactamente 8 dígitos numéricos.');
      return;
    }
    setLoading(true);
    setError('');
    setSuccess('');
    setShowAdmision(false);
    setAdmisionErrors({});
    try {
      const pac = await api(`/api/pacientes/arbol/buscar/${dniLimpio}`);
      setPaciente(pac);

      // Cargar historial de atenciones clínicas de forma aislada
      try {
        const hist = await api(`/api/consultas?pacienteId=${pac.id}`);
        setConsultas(Array.isArray(hist) ? hist : (hist?.content || []));
      } catch (histErr) {
        console.warn('No se pudieron cargar las consultas del paciente:', histErr);
        setConsultas([]);
      }
    } catch {
      setPaciente(null);
      setConsultas([]);
      if (puedeAdmitir) {
        setError(`El documento DNI ${dniLimpio} no fue encontrado en el sistema. Puedes completar el formulario de admisión rápida a continuación.`);
        setShowAdmision(true);
        setAdmisionForm((prev) => ({ ...prev, dni: dniLimpio }));
      } else {
        setError(`El documento DNI ${dniLimpio} no fue encontrado en el sistema.`);
        setShowAdmision(false);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleAdmitirPaciente = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    const errors = validateFields(admisionForm, ADMISION_FIELDS);
    if (Object.keys(errors).length > 0) {
      setAdmisionErrors(errors);
      return;
    }

    setAdmisionErrors({});
    setGuardandoAdmision(true);
    try {
      const nuevo = await api('/api/pacientes', {
        method: 'POST',
        body: {
          ...admisionForm,
          dni: admisionForm.dni.trim(),
          nombres: admisionForm.nombres.trim(),
          apellidos: admisionForm.apellidos.trim(),
          telefono: admisionForm.telefono.trim(),
          correo: admisionForm.correo.trim().toLowerCase(),
        },
      });
      const msg = `Paciente ${nuevo.nombres} ${nuevo.apellidos} registrado y admitido con éxito.`;
      setSuccess(msg);
      toast.success(msg);
      setShowAdmision(false);
      setPaciente(nuevo);
      setConsultas([]);
      setDni(nuevo.dni);
      cargarDirectorio();
    } catch (err) {
      if (err.fields && Object.keys(err.fields).length > 0) {
        setAdmisionErrors(err.fields);
      }
      const msg = err.message || 'Error al admitir paciente.';
      setError(msg);
      toast.error(msg);
    } finally {
      setGuardandoAdmision(false);
    }
  };

  const cargarDirectorio = async () => {
    setLoadingDirectorio(true);
    try {
      const lista = await api('/api/pacientes/arbol/en-orden');
      setPacientesDirectorio(Array.isArray(lista) ? lista : []);
    } catch {
      setPacientesDirectorio([]);
    } finally {
      setLoadingDirectorio(false);
    }
  };

  useEffect(() => {
    if (tab === 'directorio' && !isPaciente) {
      cargarDirectorio();
    }
  }, [tab, isPaciente]);

  useEffect(() => {
    if (isPaciente && user.pacienteId) {
      const cargarHistorialPropio = async () => {
        setLoading(true);
        setError('');
        try {
          const pac = await api(`/api/pacientes/${user.pacienteId}`);
          setPaciente(pac);
          setDni(pac.dni);
          const hist = await api(`/api/consultas?pacienteId=${user.pacienteId}`);
          setConsultas(Array.isArray(hist) ? hist : (hist?.content || []));
        } catch (err) {
          setError(err.message || 'Error al cargar tu historial clínico.');
        } finally {
          setLoading(false);
        }
      };
      cargarHistorialPropio();
    }
  }, [isPaciente, user.pacienteId]);

  const seleccionarPacienteDeDirectorio = async (p) => {
    setPaciente(p);
    setDni(p.dni);
    setTab('buscar');
    setShowAdmision(false);
    try {
      const hist = await api(`/api/consultas?pacienteId=${p.id}`);
      setConsultas(Array.isArray(hist) ? hist : (hist?.content || []));
    } catch {
      setConsultas([]);
    }
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-200">
      {/* Encabezado y Selector Accesible de Pestañas */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            {isPaciente ? 'Mi Historial Clínico' : (isMedico ? 'Ficha Clínica y Diagnóstico' : 'Admisión y Ficha Clínica')}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {isPaciente
              ? 'Consulta tus datos clínicos registrados, diagnósticos y atenciones médicas realizadas.'
              : isMedico
              ? 'Búsqueda de pacientes por DNI y consulta de antecedentes clínicos.'
              : 'Búsqueda instantánea de pacientes por DNI, registro de admisión y consulta de historial médico.'}
          </p>
        </div>

        {/* Tablist Accesible (solo para personal administrativo y médico) */}
        {!isPaciente && (
          <div
            role="tablist"
            aria-label="Modo de consulta de pacientes"
            className="flex bg-slate-200/80 p-1 rounded-2xl self-start"
          >
            <button
              role="tab"
              id="tab-buscar"
              aria-selected={tab === 'buscar'}
              aria-controls="panel-buscar"
              onClick={() => setTab('buscar')}
              className={`px-5 py-2 rounded-xl text-xs font-bold transition-all min-h-[40px] flex items-center gap-1.5 ${
                tab === 'buscar'
                  ? 'bg-white text-[#006591] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">search</span>
              Búsqueda por DNI
            </button>
            <button
              role="tab"
              id="tab-directorio"
              aria-selected={tab === 'directorio'}
              aria-controls="panel-directorio"
              onClick={() => setTab('directorio')}
              className={`px-5 py-2 rounded-xl text-xs font-bold transition-all min-h-[40px] flex items-center gap-1.5 ${
                tab === 'directorio'
                  ? 'bg-white text-[#006591] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">groups</span>
              Directorio de Pacientes
            </button>
          </div>
        )}
      </div>

      {/* Alertas Accesibles */}
      {error && (
        <div role="alert" aria-live="polite" className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-3 shadow-xs">
          <span className="material-symbols-outlined text-rose-600 text-[20px] shrink-0 mt-0.5" aria-hidden="true">
            info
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

      {/* PESTAÑA 1: BUSCADOR POR DNI Y ADMISIÓN */}
      {tab === 'buscar' && (
        <div id="panel-buscar" role="tabpanel" aria-labelledby="tab-buscar" className="space-y-6">
          {/* Cargando historial propio de paciente */}
          {isPaciente && loading && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-12 text-center">
              <span className="material-symbols-outlined text-[#006591] text-[40px] animate-spin">
                progress_activity
              </span>
              <p className="text-sm font-semibold text-slate-600 mt-2">Cargando tu información clínica...</p>
            </div>
          )}

          {isPaciente && !loading && !paciente && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-12 text-center">
              <span className="material-symbols-outlined text-slate-400 text-[48px]">
                medical_information
              </span>
              <p className="text-sm font-semibold text-slate-700 mt-2">No se encontró una ficha clínica vinculada a tu cuenta.</p>
              <p className="text-xs text-slate-500 mt-1">Por favor, acércate a recepción o solicita la verificación de tus datos.</p>
            </div>
          )}

          {/* Buscador Rápido por DNI (Solo personal médico/recepción) */}
          {!isPaciente && (
            <form
              onSubmit={buscarPaciente}
              className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 flex flex-col sm:flex-row gap-4 items-end"
            >
              <div className="flex-1 w-full">
                <label htmlFor="input-dni-buscar" className="text-xs font-bold text-slate-700 block mb-1.5">
                  Número de Documento (DNI del Paciente) <span className="text-rose-600" aria-hidden="true">*</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 material-symbols-outlined text-slate-400 text-[20px]" aria-hidden="true">
                    badge
                  </span>
                  <input
                    id="input-dni-buscar"
                    type="text"
                    inputMode="numeric"
                    required
                    maxLength={8}
                    placeholder="Ingresa los 8 dígitos del DNI..."
                    value={dni}
                    onChange={(e) => setDni(sanitizeDigits(e.target.value, 8))}
                    className="w-full pl-11 pr-4 py-3 border border-slate-300 rounded-xl text-sm bg-white text-slate-900 font-mono tracking-wider focus:border-[#006591] focus:ring-2 focus:ring-[#006591]/20 outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full sm:w-auto bg-[#006591] hover:bg-[#004d70] disabled:opacity-60 text-white px-7 py-3 rounded-xl text-sm font-bold transition-all flex items-center justify-center gap-2 shadow-sm min-h-[44px]"
              >
                <span className="material-symbols-outlined text-[20px]">search</span>
                {loading ? 'Buscando paciente...' : 'Buscar Paciente'}
              </button>
            </form>
          )}

          {/* Formulario de Admisión de Paciente si no existe en el sistema (Exclusivo Admisión / Recepción) */}
          {puedeAdmitir && showAdmision && (
            <section
              aria-labelledby="form-admision-title"
              className="bg-sky-50/60 border-2 border-dashed border-[#006591] rounded-2xl p-6 space-y-4 shadow-xs animate-in fade-in duration-150"
            >
              <div className="flex items-center gap-2.5 text-[#006591] pb-2 border-b border-sky-200">
                <span className="material-symbols-outlined text-[24px]">person_add</span>
                <h2 id="form-admision-title" className="text-base font-bold text-slate-900">
                  Admisión Rápida de Paciente Nuevo
                </h2>
              </div>
              <p className="text-xs text-slate-600">
                El paciente no registra historia clínica previa. Ingresa sus datos personales para darlo de alta en el centro de salud.
              </p>

              <form noValidate onSubmit={handleAdmitirPaciente} className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="adm-dni" className="text-xs font-bold text-slate-700 block mb-1">
                    DNI (8 dígitos) <span className="text-rose-600" aria-hidden="true">*</span>
                  </label>
                  <input
                    id="adm-dni"
                    type="text"
                    inputMode="numeric"
                    required
                    maxLength={8}
                    aria-invalid={Boolean(admisionErrors.dni)}
                    value={admisionForm.dni}
                    onChange={(e) => handleAdmisionChange('dni', e.target.value)}
                    className={`w-full px-3 py-2 border rounded-xl text-xs bg-white text-slate-900 font-mono outline-none ${
                      admisionErrors.dni
                        ? 'border-rose-500 focus:border-rose-600 focus:ring-2 focus:ring-rose-500/20'
                        : 'border-slate-300 focus:border-[#006591] focus:ring-2 focus:ring-[#006591]/20'
                    }`}
                  />
                  {admisionErrors.dni && <p role="alert" className="mt-1 text-[11px] text-rose-600 font-semibold">{admisionErrors.dni}</p>}
                </div>

                <div>
                  <label htmlFor="adm-nombres" className="text-xs font-bold text-slate-700 block mb-1">
                    Nombres <span className="text-rose-600" aria-hidden="true">*</span>
                  </label>
                  <input
                    id="adm-nombres"
                    type="text"
                    required
                    maxLength={100}
                    aria-invalid={Boolean(admisionErrors.nombres)}
                    value={admisionForm.nombres}
                    onChange={(e) => handleAdmisionChange('nombres', e.target.value)}
                    className={`w-full px-3 py-2 border rounded-xl text-xs bg-white text-slate-900 outline-none ${
                      admisionErrors.nombres
                        ? 'border-rose-500 focus:border-rose-600 focus:ring-2 focus:ring-rose-500/20'
                        : 'border-slate-300 focus:border-[#006591] focus:ring-2 focus:ring-[#006591]/20'
                    }`}
                  />
                  {admisionErrors.nombres && <p role="alert" className="mt-1 text-[11px] text-rose-600 font-semibold">{admisionErrors.nombres}</p>}
                </div>

                <div>
                  <label htmlFor="adm-apellidos" className="text-xs font-bold text-slate-700 block mb-1">
                    Apellidos <span className="text-rose-600" aria-hidden="true">*</span>
                  </label>
                  <input
                    id="adm-apellidos"
                    type="text"
                    required
                    maxLength={100}
                    aria-invalid={Boolean(admisionErrors.apellidos)}
                    value={admisionForm.apellidos}
                    onChange={(e) => handleAdmisionChange('apellidos', e.target.value)}
                    className={`w-full px-3 py-2 border rounded-xl text-xs bg-white text-slate-900 outline-none ${
                      admisionErrors.apellidos
                        ? 'border-rose-500 focus:border-rose-600 focus:ring-2 focus:ring-rose-500/20'
                        : 'border-slate-300 focus:border-[#006591] focus:ring-2 focus:ring-[#006591]/20'
                    }`}
                  />
                  {admisionErrors.apellidos && <p role="alert" className="mt-1 text-[11px] text-rose-600 font-semibold">{admisionErrors.apellidos}</p>}
                </div>

                <div>
                  <label htmlFor="adm-fnac" className="text-xs font-bold text-slate-700 block mb-1">
                    Fecha de Nacimiento <span className="text-rose-600" aria-hidden="true">*</span>
                  </label>
                  <input
                    id="adm-fnac"
                    type="date"
                    required
                    max={maxBirthDate}
                    aria-invalid={Boolean(admisionErrors.fechaNacimiento)}
                    value={admisionForm.fechaNacimiento}
                    onChange={(e) => handleAdmisionChange('fechaNacimiento', e.target.value)}
                    className={`w-full px-3 py-2 border rounded-xl text-xs bg-white text-slate-900 outline-none ${
                      admisionErrors.fechaNacimiento
                        ? 'border-rose-500 focus:border-rose-600 focus:ring-2 focus:ring-rose-500/20'
                        : 'border-slate-300 focus:border-[#006591] focus:ring-2 focus:ring-[#006591]/20'
                    }`}
                  />
                  {admisionErrors.fechaNacimiento && <p role="alert" className="mt-1 text-[11px] text-rose-600 font-semibold">{admisionErrors.fechaNacimiento}</p>}
                </div>

                <div>
                  <label htmlFor="adm-tel" className="text-xs font-bold text-slate-700 block mb-1">
                    Teléfono (9 dígitos) <span className="text-rose-600" aria-hidden="true">*</span>
                  </label>
                  <input
                    id="adm-tel"
                    type="tel"
                    inputMode="numeric"
                    required
                    maxLength={9}
                    aria-invalid={Boolean(admisionErrors.telefono)}
                    value={admisionForm.telefono}
                    onChange={(e) => handleAdmisionChange('telefono', e.target.value)}
                    className={`w-full px-3 py-2 border rounded-xl text-xs bg-white text-slate-900 font-mono outline-none ${
                      admisionErrors.telefono
                        ? 'border-rose-500 focus:border-rose-600 focus:ring-2 focus:ring-rose-500/20'
                        : 'border-slate-300 focus:border-[#006591] focus:ring-2 focus:ring-[#006591]/20'
                    }`}
                  />
                  {admisionErrors.telefono && <p role="alert" className="mt-1 text-[11px] text-rose-600 font-semibold">{admisionErrors.telefono}</p>}
                </div>

                <div>
                  <label htmlFor="adm-correo" className="text-xs font-bold text-slate-700 block mb-1">
                    Correo Electrónico <span className="text-rose-600" aria-hidden="true">*</span>
                  </label>
                  <input
                    id="adm-correo"
                    type="email"
                    required
                    maxLength={100}
                    aria-invalid={Boolean(admisionErrors.correo)}
                    value={admisionForm.correo}
                    onChange={(e) => handleAdmisionChange('correo', e.target.value)}
                    className={`w-full px-3 py-2 border rounded-xl text-xs bg-white text-slate-900 outline-none ${
                      admisionErrors.correo
                        ? 'border-rose-500 focus:border-rose-600 focus:ring-2 focus:ring-rose-500/20'
                        : 'border-slate-300 focus:border-[#006591] focus:ring-2 focus:ring-[#006591]/20'
                    }`}
                  />
                  {admisionErrors.correo && <p role="alert" className="mt-1 text-[11px] text-rose-600 font-semibold">{admisionErrors.correo}</p>}
                </div>

                <div className="sm:col-span-2 md:col-span-3">
                  <label htmlFor="adm-alergias" className="text-xs font-bold text-slate-700 block mb-1">
                    Alergias Conocidas
                  </label>
                  <input
                    id="adm-alergias"
                    type="text"
                    placeholder="Ej. Penicilina, sulfamidas, mariscos, o ninguna..."
                    value={admisionForm.alergias}
                    onChange={(e) => setAdmisionForm({ ...admisionForm, alergias: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white text-slate-900 focus:border-[#006591] focus:ring-2 focus:ring-[#006591]/20 outline-none"
                  />
                </div>

                <div className="sm:col-span-2 md:col-span-3 flex justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAdmision(false)}
                    className="px-4 py-2 border border-slate-300 text-slate-700 rounded-xl text-xs font-semibold hover:bg-slate-100 min-h-[40px]"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={guardandoAdmision}
                    className="bg-[#006591] hover:bg-[#004d70] disabled:opacity-60 text-white px-6 py-2 rounded-xl text-xs font-bold shadow-sm min-h-[40px]"
                  >
                    {guardandoAdmision ? 'Admitiendo...' : 'Registrar y Admitir Paciente'}
                  </button>
                </div>
              </form>
            </section>
          )}

          {/* Ficha Médica e Historial Clínico del Paciente */}
          {paciente && (
            <article
              aria-labelledby="ficha-paciente-title"
              className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 sm:p-8 space-y-6 animate-in fade-in"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-slate-200">
                <div className="flex items-center gap-4">
                  <ProfileAvatar
                    name={paciente.correo || paciente.dni || `${paciente.nombres} ${paciente.apellidos}`}
                    size={56}
                    shape="rounded"
                    className="shadow-xs"
                    title={`${paciente.nombres} ${paciente.apellidos}`}
                  />
                  <div>
                    <span className="text-[11px] font-extrabold text-[#006591] uppercase tracking-wider block">
                      Ficha Médica del Paciente
                    </span>
                    <h2 id="ficha-paciente-title" className="text-xl sm:text-2xl font-extrabold text-slate-900">
                      {paciente.nombres} {paciente.apellidos}
                    </h2>
                    <p className="text-xs text-slate-500 font-mono mt-0.5 tabular-nums">
                      DNI: {paciente.dni}
                      {calculateAgeYears(paciente.fechaNacimiento) !== null &&
                        ` · ${calculateAgeYears(paciente.fechaNacimiento)} años`}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 self-start">
                  <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-full text-xs font-bold">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" aria-hidden="true" />
                    Paciente Activo
                  </span>
                  {puedeAdmitir && (
                    <Link
                      to={`/appointments?pacienteId=${paciente.id}`}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#006591] hover:bg-[#004d70] text-white rounded-xl text-xs font-bold shadow-xs transition-all"
                    >
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                        calendar_add_on
                      </span>
                      Agendar Cita
                    </Link>
                  )}
                </div>
              </div>

              {/* Alerta clínica prominente si el paciente registra alergias */}
              {paciente.alergias && (
                <div
                  role="alert"
                  className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-3"
                >
                  <span
                    className="w-8 h-8 rounded-lg bg-rose-100 text-rose-600 flex items-center justify-center shrink-0"
                    aria-hidden="true"
                  >
                    <span className="material-symbols-outlined text-[20px]">warning</span>
                  </span>
                  <div className="text-xs">
                    <span className="font-extrabold uppercase tracking-wider text-rose-700 text-[10px] block">
                      Alerta Clínica · Alergias Conocidas
                    </span>
                    <p className="font-bold text-rose-900 mt-0.5">{paciente.alergias}</p>
                  </div>
                </div>
              )}

              {/* Datos de contacto y médicos */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 text-xs bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div>
                  <span className="text-slate-500 block font-semibold">Teléfono</span>
                  <span className="font-bold text-slate-900 mt-0.5 block font-mono tabular-nums">
                    {paciente.telefono || '-'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block font-semibold">Correo Electrónico</span>
                  <span className="font-bold text-slate-900 mt-0.5 block truncate">{paciente.correo || '-'}</span>
                </div>
                <div>
                  <span className="text-slate-500 block font-semibold">Alergias</span>
                  <span className={`font-bold mt-0.5 block ${paciente.alergias ? 'text-rose-700' : 'text-emerald-700'}`}>
                    {paciente.alergias || 'Ninguna registrada'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block font-semibold">Antecedentes Médicos</span>
                  <span className="font-bold text-slate-900 mt-0.5 block">
                    {paciente.historialMedico || 'Sin antecedentes'}
                  </span>
                </div>
              </div>

              {/* Historial Clínico de Consultas (Línea de Tiempo) */}
              <section aria-labelledby="historial-consultas-heading" className="pt-4 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 id="historial-consultas-heading" className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <span className="material-symbols-outlined text-[#006591]">history_edu</span>
                    Historial de Atenciones Clínicas ({consultas.length})
                  </h3>
                </div>

                {consultas.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-300">
                    <span className="material-symbols-outlined text-3xl text-slate-400 mb-1">folder_open</span>
                    <p className="font-semibold text-slate-700">El paciente no registra atenciones médicas pasadas.</p>
                    <p className="text-slate-500 mt-0.5">
                      Sus futuras consultas y recetas aparecerán registradas cronológicamente aquí.
                    </p>
                  </div>
                ) : (
                  <ol className="relative space-y-4 before:content-[''] before:absolute before:left-[15px] before:top-3 before:bottom-3 before:w-px before:bg-slate-200">
                    {consultas.map((c, idx) => (
                      <li key={c.id} className="relative pl-10">
                        <span
                          className={`absolute left-2 top-5 w-4 h-4 rounded-full border-2 border-white shadow-2xs flex items-center justify-center ${
                            idx === 0 ? 'bg-[#006591]' : 'bg-slate-300'
                          }`}
                          aria-hidden="true"
                        />
                        <div className="p-5 bg-white rounded-2xl border border-slate-200 shadow-2xs space-y-3 hover:border-slate-300 transition-colors">
                          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2.5 border-b border-slate-100">
                            <span className="font-bold text-[#006591] text-xs flex items-center gap-1.5">
                              <span className="material-symbols-outlined text-[16px]">stethoscope</span>
                              Atendido por {c.medicoNombre}
                            </span>
                            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 bg-slate-100 px-2.5 py-0.5 rounded-full tabular-nums">
                                <span className="material-symbols-outlined text-[13px]" aria-hidden="true">schedule</span>
                                {new Date(c.fechaAtencion).toLocaleString('es-PE', {
                                  dateStyle: 'medium',
                                  timeStyle: 'short',
                                })}
                              </span>
                              <button
                                type="button"
                                disabled={descargandoPdfId === c.id}
                                onClick={async () => {
                                  setDescargandoPdfId(c.id);
                                  try {
                                    await downloadPrescriptionPdf({ consulta: c, paciente });
                                    toast.success('Receta médica descargada en PDF con código QR.');
                                  } catch (err) {
                                    toast.error(err.message || 'No se pudo generar la receta PDF.');
                                  } finally {
                                    setDescargandoPdfId(null);
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-[#006591] text-[#006591] hover:text-white border border-sky-200 hover:border-[#006591] text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-60"
                              >
                                <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                                  picture_as_pdf
                                </span>
                                {descargandoPdfId === c.id ? 'Generando...' : 'Receta PDF'}
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                            <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                              <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 block mb-1">
                                Diagnóstico
                              </span>
                              <p className="text-slate-900 font-semibold leading-relaxed">{c.diagnostico}</p>
                            </div>

                            <div className="p-3 rounded-xl bg-sky-50/50 border border-sky-100">
                              <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#006591] block mb-1">
                                Tratamiento y Receta
                              </span>
                              <p className="text-slate-900 font-medium leading-relaxed whitespace-pre-line">
                                {c.tratamiento}
                              </p>
                            </div>
                          </div>

                          {c.observaciones && (
                            <p className="text-xs text-slate-600 bg-amber-50/50 border border-amber-100 px-3 py-2 rounded-xl">
                              <strong className="text-slate-700 mr-1">Observaciones:</strong> {c.observaciones}
                            </p>
                          )}
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            </article>
          )}
        </div>
      )}

      {/* PESTAÑA 2: DIRECTORIO GENERAL DE PACIENTES */}
      {tab === 'directorio' && (
        <section
          id="panel-directorio"
          role="tabpanel"
          aria-labelledby="tab-directorio"
          className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden"
        >
          <div className="p-6 border-b border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <span className="material-symbols-outlined text-[#006591]">groups</span>
                  Directorio General de Pacientes Registrados
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Padrón clínico de pacientes ordenados por documento nacional de identidad.
                </p>
              </div>
              <span className="text-xs font-bold text-slate-600 px-3 py-1 bg-slate-100 rounded-full self-start tabular-nums">
                {pacientesDirectorioFiltrados.length} de {pacientesDirectorio.length} pacientes
              </span>
            </div>

            {/* Buscador instantáneo del directorio */}
            <div className="relative max-w-md">
              <span
                className="material-symbols-outlined text-slate-400 text-[18px] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              >
                search
              </span>
              <input
                type="text"
                aria-label="Filtrar pacientes por nombre, DNI o correo"
                value={filtroDirectorio}
                onChange={(e) => setFiltroDirectorio(e.target.value)}
                placeholder="Filtrar por nombre, apellido, DNI o correo..."
                className="w-full pl-10 pr-9 py-2.5 border border-slate-300 rounded-xl text-xs bg-slate-50 focus:bg-white text-slate-900 placeholder:text-slate-400 focus:border-[#006591] focus:ring-2 focus:ring-[#006591]/20 outline-none"
              />
              {filtroDirectorio && (
                <button
                  type="button"
                  onClick={() => setFiltroDirectorio('')}
                  aria-label="Limpiar filtro del directorio"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-0.5 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px]">cancel</span>
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <caption className="sr-only">Directorio general de pacientes admitidos</caption>
              <thead className="bg-slate-100/80 text-xs font-bold uppercase tracking-wider text-slate-700 border-b border-slate-200">
                <tr>
                  <th scope="col" className="py-3 px-4">DNI</th>
                  <th scope="col" className="py-3 px-4">Paciente</th>
                  <th scope="col" className="py-3 px-4">Teléfono</th>
                  <th scope="col" className="py-3 px-4">Correo Electrónico</th>
                  <th scope="col" className="py-3 px-4">Alergias</th>
                  <th scope="col" className="py-3 px-4 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {loadingDirectorio ? (
                  <TableSkeletonRows rows={5} columns={6} />
                ) : pacientesDirectorioFiltrados.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="py-10 text-center text-xs text-slate-500">
                      {pacientesDirectorio.length === 0
                        ? 'No hay pacientes registrados en el sistema todavía.'
                        : `No se encontraron pacientes que coincidan con "${filtroDirectorio}".`}
                    </td>
                  </tr>
                ) : (
                  pacientesDirectorioFiltrados.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3.5 px-4 font-mono font-bold text-xs text-[#006591] tabular-nums">{p.dni}</td>
                      <td className="py-3.5 px-4 font-bold text-slate-900">
                        {p.nombres} {p.apellidos}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-700 font-mono font-medium tabular-nums">
                        {p.telefono || '-'}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600">{p.correo || '-'}</td>
                      <td className="py-3.5 px-4 text-xs font-medium">
                        {p.alergias ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 font-bold text-[11px]">
                            <span className="material-symbols-outlined text-[12px]" aria-hidden="true">warning</span>
                            {p.alergias}
                          </span>
                        ) : (
                          <span className="text-slate-400">Ninguna</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => seleccionarPacienteDeDirectorio(p)}
                          aria-label={`Ver ficha médica de ${p.nombres} ${p.apellidos}`}
                          className="px-3.5 py-1.5 text-xs bg-sky-50 text-[#006591] hover:bg-[#006591] hover:text-white rounded-xl font-bold transition-all shadow-2xs min-h-[36px] cursor-pointer"
                        >
                          Ver Ficha Clínica
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}