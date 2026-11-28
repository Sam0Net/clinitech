import { useState, useEffect } from 'react';
import { api } from '../api';
import Modal from '../components/Modal';
import ConfirmDialog from '../components/ConfirmDialog';
import PasswordChecklist from '../components/PasswordChecklist';
import ProfileAvatar from '../components/ProfileAvatar';
import { useToast } from '../components/ToastProvider';
import { validatePassword, validateUsername } from '../utils/validation';

const ROLE_LABELS = {
  ADMIN: 'Administrador',
  MEDICO: 'Médico',
  RECEPCIONISTA: 'Recepción',
  PACIENTE: 'Paciente',
};

export default function UsersManagement() {
  const toast = useToast();
  const currentUser = JSON.parse(localStorage.getItem('clinitech_user') || '{}');

  const [usuarios, setUsuarios] = useState([]);
  const [medicos, setMedicos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Filtros
  const [q, setQ] = useState('');
  const [rolFiltro, setRolFiltro] = useState('ALL');

  // Modal Crear Usuario
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [showCreatePassword, setShowCreatePassword] = useState(false);
  const [createErrors, setCreateErrors] = useState({});
  const [createForm, setCreateForm] = useState({
    username: '',
    password: '',
    rol: 'RECEPCIONISTA',
    medicoId: '',
  });

  // Modal Resetear Contraseña
  const [showResetModal, setShowResetModal] = useState(false);
  const [userToReset, setUserToReset] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resetError, setResetError] = useState('');
  const [reseteando, setReseteando] = useState(false);

  // Confirmación Cambiar Estado
  const [userToToggle, setUserToToggle] = useState(null);
  const [cambiandoEstado, setCambiandoEstado] = useState(false);

  // Confirmación Eliminar Usuario
  const [userToDelete, setUserToDelete] = useState(null);
  const [eliminando, setEliminando] = useState(false);

  const cargarDatos = async () => {
    try {
      setLoading(true);
      setError('');
      const params = new URLSearchParams();
      if (q.trim()) params.append('q', q.trim());
      if (rolFiltro !== 'ALL') params.append('rol', rolFiltro);

      const [usersData, medsData] = await Promise.all([
        api(`/api/auth/usuarios?${params.toString()}`),
        api('/api/medicos').catch(() => []),
      ]);

      setUsuarios(Array.isArray(usersData) ? usersData : []);
      setMedicos(Array.isArray(medsData) ? medsData : (medsData?.content || []));
    } catch (err) {
      setError(err.message || 'Error al cargar catálogo de usuarios.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    cargarDatos();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rolFiltro]);

  const handleBuscar = (e) => {
    e.preventDefault();
    cargarDatos();
  };

  const handleCrearUsuario = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    const errors = {};
    const userErr = validateUsername(createForm.username);
    if (userErr) errors.username = userErr;
    const passErr = validatePassword(createForm.password);
    if (passErr) errors.password = passErr;
    if (createForm.rol === 'MEDICO' && !createForm.medicoId) {
      errors.medicoId = 'Debes seleccionar el médico al que se vinculará esta cuenta.';
    }

    if (Object.keys(errors).length > 0) {
      setCreateErrors(errors);
      return;
    }

    setCreateErrors({});
    setGuardando(true);
    try {
      const payload = {
        username: createForm.username.trim(),
        password: createForm.password,
        rol: createForm.rol,
        medicoId: createForm.rol === 'MEDICO' && createForm.medicoId ? Number(createForm.medicoId) : null,
        pacienteId: null,
      };

      await api('/api/auth/usuarios', {
        method: 'POST',
        body: payload,
      });

      const msg = `Cuenta institucional "@${createForm.username.trim()}" creada con perfil ${ROLE_LABELS[createForm.rol] || createForm.rol}.`;
      setSuccess(msg);
      toast.success(msg);
      setShowCreateModal(false);
      setCreateForm({
        username: '',
        password: '',
        rol: 'RECEPCIONISTA',
        medicoId: '',
      });
      setShowCreatePassword(false);
      cargarDatos();
    } catch (err) {
      if (err.fields && Object.keys(err.fields).length > 0) {
        setCreateErrors(err.fields);
      } else if (err.status === 409) {
        setCreateErrors({ username: err.message || 'Este nombre de usuario ya existe.' });
      } else {
        setCreateErrors({ general: err.message || 'No se pudo crear la cuenta de usuario.' });
      }
    } finally {
      setGuardando(false);
    }
  };

  const handleConfirmToggleEstado = async () => {
    if (!userToToggle) return;
    const nuevoEstado = !userToToggle.activo;
    setError('');
    setSuccess('');
    setCambiandoEstado(true);
    try {
      await api(`/api/auth/usuarios/${userToToggle.id}/estado`, {
        method: 'PATCH',
        body: { activo: nuevoEstado },
      });
      const msg = `Acceso de "@${userToToggle.username}" actualizado a ${nuevoEstado ? 'Activo' : 'Inactivo'}.`;
      setSuccess(msg);
      toast.success(msg);
      setUserToToggle(null);
      cargarDatos();
    } catch (err) {
      const msg = err.message || 'No se pudo actualizar el estado del usuario.';
      setError(msg);
      toast.error(msg);
    } finally {
      setCambiandoEstado(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (!userToReset) return;

    const passErr = validatePassword(newPassword);
    if (passErr) {
      setResetError(passErr);
      return;
    }

    setResetError('');
    setError('');
    setSuccess('');
    setReseteando(true);
    try {
      await api(`/api/auth/usuarios/${userToReset.id}/password`, {
        method: 'PATCH',
        body: { password: newPassword },
      });
      const msg = `Contraseña restablecida con éxito para "@${userToReset.username}".`;
      setSuccess(msg);
      toast.success(msg);
      setShowResetModal(false);
      setUserToReset(null);
      setNewPassword('');
      setShowResetPassword(false);
    } catch (err) {
      setResetError(err.fields?.password || err.message || 'No se pudo restablecer la contraseña.');
    } finally {
      setReseteando(false);
    }
  };

  const handleEliminarUsuario = async () => {
    if (!userToDelete) return;
    if (userToDelete.id === currentUser.userId) {
      toast.error('No puedes eliminar tu propia cuenta activa.');
      setUserToDelete(null);
      return;
    }
    setError('');
    setSuccess('');
    setEliminando(true);
    try {
      await api(`/api/auth/usuarios/${userToDelete.id}`, {
        method: 'DELETE',
      });
      const msg = `Usuario "@${userToDelete.username}" eliminado definitivamente del sistema.`;
      setSuccess(msg);
      toast.success(msg);
      setUserToDelete(null);
      cargarDatos();
    } catch (err) {
      const msg = err.message || 'No se pudo eliminar el usuario.';
      setError(msg);
      toast.error(msg);
    } finally {
      setEliminando(false);
    }
  };

  // Contadores para métricas
  const totalUsuarios = usuarios.length;
  const totalRecepcion = usuarios.filter((u) => u.rol === 'RECEPCIONISTA').length;
  const totalMedicos = usuarios.filter((u) => u.rol === 'MEDICO').length;
  const totalAdmins = usuarios.filter((u) => u.rol === 'ADMIN').length;

  return (
    <div className="space-y-8 animate-in fade-in">
      {/* Encabezado y Acción Principal */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Gestión de Usuarios y Accesos
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Administración centralizada de cuentas del personal hospitalario (Recepción, Médicos, Administradores).
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setError('');
            setCreateErrors({});
            setShowCreatePassword(false);
            setShowCreateModal(true);
          }}
          className="self-start sm:self-auto inline-flex items-center gap-2 px-5 py-2.5 bg-[#006591] hover:bg-[#004d70] text-white rounded-xl text-xs font-bold transition-all shadow-sm active:scale-95 min-h-[44px] cursor-pointer"
        >
          <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
            person_add
          </span>
          Nuevo Usuario Institucional
        </button>
      </div>

      {/* Alertas Accesibles */}
      {error && (
        <div
          role="alert"
          aria-live="polite"
          className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-start justify-between gap-3 shadow-xs"
        >
          <div className="flex items-start gap-3">
            <span className="material-symbols-outlined text-rose-600 text-[20px] shrink-0 mt-0.5" aria-hidden="true">
              error
            </span>
            <div className="text-xs text-rose-800 font-medium">{error}</div>
          </div>
          <button
            type="button"
            onClick={() => setError('')}
            aria-label="Cerrar alerta"
            className="text-rose-400 hover:text-rose-700 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>
      )}

      {success && (
        <div
          role="alert"
          aria-live="polite"
          className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start justify-between gap-3 shadow-xs"
        >
          <div className="flex items-start gap-3">
            <span className="material-symbols-outlined text-emerald-600 text-[20px] shrink-0 mt-0.5" aria-hidden="true">
              check_circle
            </span>
            <div className="text-xs text-emerald-800 font-medium">{success}</div>
          </div>
          <button
            type="button"
            onClick={() => setSuccess('')}
            aria-label="Cerrar notificación"
            className="text-emerald-500 hover:text-emerald-800 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>
      )}

      {/* Métricas de Cuentas */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center text-slate-700">
            <span className="material-symbols-outlined text-[24px]">group</span>
          </div>
          <div>
            <span className="text-2xl font-extrabold text-slate-900 tabular-nums">{totalUsuarios}</span>
            <p className="text-xs text-slate-500 font-semibold">Total de Usuarios</p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-teal-50 flex items-center justify-center text-teal-700">
            <span className="material-symbols-outlined text-[24px]">support_agent</span>
          </div>
          <div>
            <span className="text-2xl font-extrabold text-slate-900 tabular-nums">{totalRecepcion}</span>
            <p className="text-xs text-slate-500 font-semibold">Recepcionistas</p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-emerald-50 flex items-center justify-center text-emerald-700">
            <span className="material-symbols-outlined text-[24px]">stethoscope</span>
          </div>
          <div>
            <span className="text-2xl font-extrabold text-slate-900 tabular-nums">{totalMedicos}</span>
            <p className="text-xs text-slate-500 font-semibold">Personal Médico</p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-sky-50 flex items-center justify-center text-[#006591]">
            <span className="material-symbols-outlined text-[24px]">admin_panel_settings</span>
          </div>
          <div>
            <span className="text-2xl font-extrabold text-slate-900 tabular-nums">{totalAdmins}</span>
            <p className="text-xs text-slate-500 font-semibold">Administradores</p>
          </div>
        </div>
      </div>

      {/* Barra de Filtros y Búsqueda */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
        <form onSubmit={handleBuscar} className="flex items-center gap-2 flex-1 max-w-md">
          <div className="relative flex-1">
            <span className="material-symbols-outlined text-slate-400 text-[18px] absolute left-3 top-1/2 -translate-y-1/2">
              search
            </span>
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar por usuario o personal..."
              className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-xl text-xs bg-slate-50 focus:bg-white text-slate-800 placeholder:text-slate-400 focus:border-[#006591] focus:ring-2 focus:ring-[#006591]/20 outline-none"
            />
          </div>
          <button
            type="submit"
            className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
          >
            Buscar
          </button>
        </form>

        {/* Selector de Rol */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 md:pb-0">
          <span className="text-xs font-bold text-slate-500 whitespace-nowrap">Filtrar Rol:</span>
          {[
            { id: 'ALL', label: 'Todos' },
            { id: 'RECEPCIONISTA', label: 'Recepción' },
            { id: 'MEDICO', label: 'Médicos' },
            { id: 'ADMIN', label: 'Admin' },
            { id: 'PACIENTE', label: 'Pacientes' },
          ].map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setRolFiltro(r.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                rolFiltro === r.id
                  ? 'bg-[#006591] text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tabla de Usuarios */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Usuario</th>
                <th className="py-3 px-4">Perfil Institucional</th>
                <th className="py-3 px-4">Vinculación</th>
                <th className="py-3 px-4">Estado</th>
                <th className="py-3 px-4">Último Acceso</th>
                <th className="py-3 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400 font-medium">
                    Cargando cuentas institucionales...
                  </td>
                </tr>
              ) : usuarios.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400 font-medium">
                    No se encontraron usuarios con los filtros especificados.
                  </td>
                </tr>
              ) : (
                usuarios.map((u) => {
                  const isCurrent = u.id === currentUser.userId;

                  const badgeColors = {
                    ADMIN: 'bg-sky-100 text-[#006591] border-sky-200',
                    MEDICO: 'bg-emerald-100 text-emerald-800 border-emerald-200',
                    RECEPCIONISTA: 'bg-teal-100 text-teal-800 border-teal-200',
                    PACIENTE: 'bg-slate-100 text-slate-700 border-slate-200',
                  };

                  return (
                    <tr key={u.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3.5 px-4 font-bold text-slate-900">
                        <div className="flex items-center gap-2.5">
                          <ProfileAvatar
                            name={u.username}
                            size={34}
                            title={u.username}
                          />
                          <div>
                            <span className="block leading-tight font-extrabold">{u.username}</span>
                            {isCurrent && (
                              <span className="inline-block mt-0.5 px-1.5 py-0.5 bg-emerald-100 text-emerald-800 text-[9px] font-bold rounded">
                                Tu cuenta activa
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                            badgeColors[u.rol] || 'bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          {ROLE_LABELS[u.rol] || u.rol}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-slate-600">
                        {u.medicoNombre ? (
                          <span className="font-semibold text-slate-900">Dr(a). {u.medicoNombre}</span>
                        ) : u.pacienteNombre ? (
                          <span>Paciente: {u.pacienteNombre}</span>
                        ) : (
                          <span className="text-slate-400 italic">Personal Directo</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                            u.activo
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              u.activo ? 'bg-emerald-500' : 'bg-rose-500'
                            }`}
                          />
                          {u.activo ? 'Activo' : 'Inactivo'}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-slate-500 font-mono text-[11px] tabular-nums">
                        {u.ultimoAcceso
                          ? new Date(u.ultimoAcceso).toLocaleString('es-PE', {
                              dateStyle: 'short',
                              timeStyle: 'short',
                            })
                          : 'Sin ingresos'}
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setUserToReset(u);
                              setNewPassword('');
                              setResetError('');
                              setShowResetPassword(false);
                              setShowResetModal(true);
                            }}
                            title="Restablecer contraseña"
                            aria-label={`Restablecer contraseña de ${u.username}`}
                            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[18px]">key</span>
                          </button>

                          {!isCurrent && (
                            <>
                              <button
                                type="button"
                                onClick={() => setUserToToggle(u)}
                                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                                  u.activo
                                    ? 'bg-amber-50 hover:bg-amber-100 text-amber-800'
                                    : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700'
                                }`}
                              >
                                {u.activo ? 'Inhabilitar' : 'Reactivar'}
                              </button>

                              <button
                                type="button"
                                onClick={() => setUserToDelete(u)}
                                title="Eliminar usuario definitivamente"
                                aria-label={`Eliminar usuario ${u.username}`}
                                className="p-1.5 text-rose-600 hover:text-rose-900 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                              >
                                <span className="material-symbols-outlined text-[18px]">delete</span>
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL: CREAR NUEVO USUARIO INSTITUCIONAL */}
      <Modal
        open={showCreateModal}
        onClose={() => {
          setShowCreateModal(false);
          setCreateErrors({});
        }}
        title="Nueva Cuenta Institucional"
        subtitle="Crea el acceso para personal hospitalario."
        icon="person_add"
        size="md"
        titleId="modal-crear-title"
      >
        <form onSubmit={handleCrearUsuario} noValidate className="space-y-4">
          {createErrors.general && (
            <div role="alert" className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 font-medium">
              {createErrors.general}
            </div>
          )}

          {/* Rol */}
          <div>
            <label htmlFor="modal-rol" className="text-xs font-bold text-slate-700 block mb-1">
              Rol del Usuario <span className="text-rose-600">*</span>
            </label>
            <select
              id="modal-rol"
              value={createForm.rol}
              onChange={(e) => setCreateForm({ ...createForm, rol: e.target.value })}
              className="w-full px-3 py-2.5 border border-slate-300 rounded-xl text-xs bg-white text-slate-800 font-semibold focus:border-[#006591] focus:ring-2 focus:ring-[#006591]/20 outline-none"
            >
              <option value="RECEPCIONISTA">Recepcionista (Admisión, Citas en Ventanilla)</option>
              <option value="ADMIN">Administrador (Control total del sistema)</option>
              <option value="MEDICO">Médico (Atención y Diagnóstico Clínico)</option>
            </select>
            <p className="text-[11px] text-slate-500 mt-1">
              {createForm.rol === 'RECEPCIONISTA' &&
                'Permite admitir nuevos pacientes, gestionar citas en ventanilla y monitorear triaje.'}
              {createForm.rol === 'ADMIN' &&
                'Permite gestionar especialidades, médicos, reportes y cuentas de usuario.'}
              {createForm.rol === 'MEDICO' &&
                'Permite atender la cola de triaje, llamar pacientes y emitir recetas médicas.'}
            </p>
          </div>

          {/* Si es Médico, vinculación obligatoria con ficha médica */}
          {createForm.rol === 'MEDICO' && (
            <div>
              <label htmlFor="modal-medico" className="text-xs font-bold text-slate-700 block mb-1">
                Vincular a Ficha Médica <span className="text-rose-600">*</span>
              </label>
              <select
                id="modal-medico"
                required
                aria-invalid={Boolean(createErrors.medicoId)}
                aria-describedby={createErrors.medicoId ? 'err-modal-medico' : undefined}
                value={createForm.medicoId}
                onChange={(e) => {
                  setCreateForm({ ...createForm, medicoId: e.target.value });
                  if (createErrors.medicoId) {
                    setCreateErrors((prev) => ({ ...prev, medicoId: undefined }));
                  }
                }}
                className={`w-full px-3 py-2 border rounded-xl text-xs bg-white text-slate-800 outline-none ${
                  createErrors.medicoId
                    ? 'border-rose-500 focus:border-rose-600 focus:ring-2 focus:ring-rose-500/20'
                    : 'border-slate-300 focus:border-[#006591] focus:ring-2 focus:ring-[#006591]/20'
                }`}
              >
                <option value="">Selecciona un médico registrado...</option>
                {medicos.map((m) => (
                  <option key={m.id} value={m.id}>
                    Dr(a). {m.nombres} {m.apellidos} ({m.especialidad?.nombre || m.especialidadNombre || 'Sin esp.'})
                  </option>
                ))}
              </select>
              {createErrors.medicoId && (
                <p id="err-modal-medico" role="alert" className="mt-1 text-[11px] text-rose-600 font-semibold flex items-center gap-1">
                  <span className="material-symbols-outlined text-[13px] shrink-0">error</span>
                  {createErrors.medicoId}
                </p>
              )}
            </div>
          )}

          {/* Usuario */}
          <div>
            <label htmlFor="modal-username" className="text-xs font-bold text-slate-700 block mb-1">
              Nombre de Usuario <span className="text-rose-600">*</span>
            </label>
            <div
              className={`relative flex items-center rounded-xl transition-all ${
                createErrors.username
                  ? 'bg-rose-50/40 border border-rose-500 focus-within:bg-white focus-within:border-rose-600 focus-within:ring-2 focus-within:ring-rose-500/20'
                  : 'bg-slate-50 border border-slate-300 focus-within:bg-white focus-within:border-[#006591] focus-within:ring-2 focus-within:ring-[#006591]/20'
              }`}
            >
              <span className="material-symbols-outlined text-slate-400 text-[18px] pl-3 pointer-events-none select-none">
                person
              </span>
              <input
                id="modal-username"
                type="text"
                required
                maxLength={50}
                aria-invalid={Boolean(createErrors.username)}
                aria-describedby={createErrors.username ? 'err-modal-username' : undefined}
                placeholder="Ej. recepcion_central, admin_turno"
                value={createForm.username}
                onChange={(e) => {
                  setCreateForm({ ...createForm, username: e.target.value });
                  if (createErrors.username) {
                    setCreateErrors((prev) => ({ ...prev, username: validateUsername(e.target.value) || undefined }));
                  }
                }}
                className="w-full bg-transparent px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 outline-none"
              />
            </div>
            {createErrors.username && (
              <p id="err-modal-username" role="alert" className="mt-1 text-[11px] text-rose-600 font-semibold flex items-center gap-1">
                <span className="material-symbols-outlined text-[13px] shrink-0">error</span>
                {createErrors.username}
              </p>
            )}
          </div>

          {/* Contraseña */}
          <div>
            <label htmlFor="modal-password" className="text-xs font-bold text-slate-700 block mb-1">
              Contraseña Inicial <span className="text-rose-600">*</span>
            </label>
            <div
              className={`relative flex items-center rounded-xl transition-all ${
                createErrors.password
                  ? 'bg-rose-50/40 border border-rose-500 focus-within:bg-white focus-within:border-rose-600 focus-within:ring-2 focus-within:ring-rose-500/20'
                  : 'bg-slate-50 border border-slate-300 focus-within:bg-white focus-within:border-[#006591] focus-within:ring-2 focus-within:ring-[#006591]/20'
              }`}
            >
              <span className="material-symbols-outlined text-slate-400 text-[18px] pl-3 pointer-events-none select-none">
                lock
              </span>
              <input
                id="modal-password"
                type={showCreatePassword ? 'text' : 'password'}
                required
                maxLength={128}
                aria-invalid={Boolean(createErrors.password)}
                aria-describedby={createErrors.password ? 'err-modal-password' : 'hint-modal-password'}
                placeholder="Ej. CliniTech2026"
                value={createForm.password}
                onChange={(e) => {
                  setCreateForm({ ...createForm, password: e.target.value });
                  if (createErrors.password) {
                    setCreateErrors((prev) => ({ ...prev, password: validatePassword(e.target.value) || undefined }));
                  }
                }}
                className="w-full bg-transparent px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 outline-none"
              />
              <button
                type="button"
                onClick={() => setShowCreatePassword((prev) => !prev)}
                aria-label={showCreatePassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                className="pr-3 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">
                  {showCreatePassword ? 'visibility_off' : 'visibility'}
                </span>
              </button>
            </div>
            <PasswordChecklist id="hint-modal-password" password={createForm.password} />
            {createErrors.password && (
              <p id="err-modal-password" role="alert" className="mt-1 text-[11px] text-rose-600 font-semibold flex items-start gap-1">
                <span className="material-symbols-outlined text-[13px] shrink-0 mt-[1px]">error</span>
                <span>{createErrors.password}</span>
              </p>
            )}
          </div>

          {/* Botones de Acción */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowCreateModal(false)}
              className="px-4 py-2 border border-slate-300 text-slate-700 hover:bg-slate-100 rounded-xl text-xs font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={guardando}
              className="px-5 py-2 bg-[#006591] hover:bg-[#004d70] disabled:opacity-60 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              {guardando ? 'Creando cuenta...' : 'Crear Cuenta Institucional'}
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: RESETEAR CONTRASEÑA */}
      <Modal
        open={Boolean(showResetModal && userToReset)}
        onClose={() => {
          setShowResetModal(false);
          setUserToReset(null);
          setResetError('');
        }}
        title="Cambiar Contraseña"
        subtitle={userToReset ? `Usuario: @${userToReset.username}` : ''}
        icon="key"
        iconTone="warning"
        size="sm"
        titleId="modal-reset-title"
      >
        <form onSubmit={handleResetPassword} noValidate className="space-y-4">
          <div>
            <label htmlFor="reset-new-pass" className="text-xs font-bold text-slate-700 block mb-1">
              Nueva Contraseña <span className="text-rose-600">*</span>
            </label>
            <div
              className={`relative flex items-center rounded-xl transition-all ${
                resetError
                  ? 'bg-rose-50/40 border border-rose-500 focus-within:bg-white focus-within:border-rose-600 focus-within:ring-2 focus-within:ring-rose-500/20'
                  : 'bg-white border border-slate-300 focus-within:border-[#006591] focus-within:ring-2 focus-within:ring-[#006591]/20'
              }`}
            >
              <input
                id="reset-new-pass"
                type={showResetPassword ? 'text' : 'password'}
                required
                maxLength={128}
                aria-invalid={Boolean(resetError)}
                aria-describedby={resetError ? 'err-reset-pass' : 'hint-reset-pass'}
                placeholder="Ej. Salud2026"
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  if (resetError) setResetError(validatePassword(e.target.value));
                }}
                className="w-full bg-transparent px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 outline-none"
              />
              <button
                type="button"
                onClick={() => setShowResetPassword((prev) => !prev)}
                aria-label={showResetPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                className="pr-3 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">
                  {showResetPassword ? 'visibility_off' : 'visibility'}
                </span>
              </button>
            </div>
            <PasswordChecklist id="hint-reset-pass" password={newPassword} />
            {resetError && (
              <p id="err-reset-pass" role="alert" className="mt-1 text-[11px] text-rose-600 font-semibold flex items-start gap-1">
                <span className="material-symbols-outlined text-[13px] shrink-0 mt-[1px]">error</span>
                <span>{resetError}</span>
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowResetModal(false)}
              className="px-3.5 py-2 border border-slate-300 text-slate-700 hover:bg-slate-100 rounded-xl text-xs font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={reseteando}
              className="px-4 py-2 bg-[#006591] hover:bg-[#004d70] disabled:opacity-60 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
            >
              {reseteando ? 'Actualizando...' : 'Actualizar Clave'}
            </button>
          </div>
        </form>
      </Modal>

      {/* DIÁLOGO: CAMBIAR ESTADO DE USUARIO */}
      <ConfirmDialog
        open={Boolean(userToToggle)}
        onClose={() => setUserToToggle(null)}
        onConfirm={handleConfirmToggleEstado}
        title={userToToggle?.activo ? 'Inhabilitar acceso' : 'Reactivar acceso'}
        subtitle={userToToggle ? `@${userToToggle.username}` : ''}
        message={
          userToToggle?.activo
            ? `¿Deseas inhabilitar el acceso de "@${userToToggle.username}"? No podrá iniciar sesión hasta que sea reactivado.`
            : `¿Deseas reactivar el acceso de "@${userToToggle?.username}" a la plataforma?`
        }
        confirmLabel={userToToggle?.activo ? 'Inhabilitar' : 'Reactivar'}
        variant={userToToggle?.activo ? 'warning' : 'primary'}
        loading={cambiandoEstado}
      />

      {/* DIÁLOGO: ELIMINAR USUARIO DEFINITIVAMENTE */}
      <ConfirmDialog
        open={Boolean(userToDelete)}
        onClose={() => setUserToDelete(null)}
        onConfirm={handleEliminarUsuario}
        title="Eliminar Usuario"
        subtitle="Acción permanente e irreversible"
        message={
          userToDelete
            ? `¿Estás seguro de que deseas eliminar permanentemente la cuenta "@${userToDelete.username}" (${ROLE_LABELS[userToDelete.rol] || userToDelete.rol})?`
            : ''
        }
        warningNote="Esta acción no se puede deshacer. Las credenciales de acceso serán eliminadas por completo del sistema."
        confirmLabel="Eliminar definitivamente"
        variant="danger"
        loading={eliminando}
      />
    </div>
  );
}
