// src/components/Sidebar.jsx
import { useEffect } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import ProfileAvatar from './ProfileAvatar';

const ROLE_LABELS = {
  ADMIN: 'Administrador',
  MEDICO: 'Médico',
  RECEPCIONISTA: 'Recepción',
  PACIENTE: 'Paciente',
};

const allMenuItems = [
  { icon: 'dashboard', label: 'Panel de control', path: '/dashboard', roles: ['ADMIN', 'MEDICO', 'RECEPCIONISTA'] },
  { icon: 'calendar_today', label: 'Citas', path: '/appointments', roles: ['ADMIN', 'MEDICO', 'PACIENTE', 'RECEPCIONISTA'] },
  { icon: 'history_edu', label: 'Historial Clínico', path: '/history', roles: ['ADMIN', 'MEDICO', 'PACIENTE', 'RECEPCIONISTA'] },
  { icon: 'psychology', label: 'Asistente IA', path: '/ai-assistant', roles: ['ADMIN', 'MEDICO', 'PACIENTE', 'RECEPCIONISTA'] },
  { icon: 'medical_services', label: 'Gestión de Médicos', path: '/doctors', roles: ['ADMIN'] },
  { icon: 'manage_accounts', label: 'Gestión de Usuarios', path: '/users', roles: ['ADMIN'] },
  { icon: 'assessment', label: 'Informes', path: '/reports', roles: ['ADMIN'] },
  { icon: 'policy', label: 'Auditoría', path: '/audit', roles: ['ADMIN'] },
];

export default function Sidebar({
  mobileOpen = false,
  onClose = () => {},
  collapsed = false,
  onToggleCollapse = () => {},
}) {
  const navigate = useNavigate();
  const user = JSON.parse(localStorage.getItem('clinitech_user') || '{}');
  const role = user.role || 'ADMIN';
  const roleLabel = ROLE_LABELS[role] || role;

  const menuItems = allMenuItems
    .filter((item) => item.roles.includes(role))
    .map((item) => {
      if (role === 'PACIENTE') {
        if (item.path === '/appointments') return { ...item, label: 'Mis Citas' };
        if (item.path === '/history') return { ...item, label: 'Mi Historial' };
      }
      if (role === 'MEDICO' && item.path === '/appointments') {
        return { ...item, label: 'Mi Agenda' };
      }
      return item;
    });

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && mobileOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen, onClose]);

  const handleLogout = () => {
    localStorage.removeItem('clinitech_token');
    localStorage.removeItem('clinitech_user');
    onClose();
    navigate('/login', { replace: true });
  };

  const renderNavContent = (isCompact = false) => (
    <div className={`flex flex-col h-full py-5 ${isCompact ? 'px-2.5' : 'px-4'}`}>
      {/* Encabezado y Logo Clínico */}
      <div className={`flex items-center ${isCompact ? 'justify-center' : 'justify-between px-1.5'} mb-7`}>
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#006591] to-[#0284c7] text-white flex items-center justify-center shadow-sm shrink-0">
            <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
              local_hospital
            </span>
          </div>
          {!isCompact && (
            <div className="min-w-0">
              <span className="text-lg font-extrabold tracking-tight text-slate-900 block leading-tight">
                CliniTech
              </span>
              <span className="text-[10px] font-bold text-[#006591] uppercase tracking-widest block">
                Gestión Clínica
              </span>
            </div>
          )}
        </div>

        {/* Botón de cierre en móvil */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar menú de navegación"
          className="md:hidden p-2 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-slate-200 transition-colors cursor-pointer"
        >
          <span className="material-symbols-outlined text-[20px]">close</span>
        </button>

        {/* Botón de colapsar en escritorio */}
        {!isCompact && (
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Contraer barra lateral"
            aria-label="Contraer barra lateral"
            className="hidden md:inline-flex p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-lg transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[19px]">chevron_left</span>
          </button>
        )}
      </div>

      {/* Expandir en modo compacto */}
      {isCompact && (
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Expandir barra lateral"
          aria-label="Expandir barra lateral"
          className="hidden md:flex items-center justify-center mb-4 p-2 text-slate-500 hover:text-[#006591] hover:bg-slate-200/70 rounded-xl transition-colors cursor-pointer"
        >
          <span className="material-symbols-outlined text-[20px]">chevron_right</span>
        </button>
      )}

      {/* Lista de navegación accesible */}
      <nav aria-label="Menú principal de la clínica" className="flex-1 space-y-1.5">
        {!isCompact && (
          <div className="px-2 pb-1.5 text-[10px] font-bold text-slate-400 uppercase tracking-widest">
            Módulos
          </div>
        )}
        {menuItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            onClick={() => onClose()}
            title={isCompact ? item.label : undefined}
            className={({ isActive }) =>
              `flex items-center ${
                isCompact ? 'justify-center px-2' : 'gap-3 px-3.5'
              } py-2.5 rounded-xl font-medium text-sm transition-all min-h-[44px] ${
                isActive
                  ? 'bg-[#006591] text-white shadow-xs font-semibold'
                  : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={`material-symbols-outlined text-[21px] shrink-0 ${
                    isActive ? 'text-white' : 'text-slate-500'
                  }`}
                  aria-hidden="true"
                >
                  {item.icon}
                </span>
                {!isCompact && <span className="truncate">{item.label}</span>}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      {/* Tarjeta de usuario y botón de cerrar sesión */}
      <div className="pt-4 border-t border-slate-200/90 space-y-2">
        <div
          title={isCompact ? `${user.username || 'Usuario'} (${roleLabel})` : undefined}
          className={`rounded-xl bg-white border border-slate-200/90 flex items-center ${
            isCompact ? 'justify-center p-2' : 'px-3 py-2.5 gap-3'
          }`}
        >
          <ProfileAvatar
            name={user.username || 'usuario'}
            size={34}
            title={user.username || 'Usuario'}
          />
          {!isCompact && (
            <div className="overflow-hidden min-w-0">
              <p className="text-xs font-bold text-slate-800 truncate">
                {user.username || 'Usuario'}
              </p>
              <p className="text-[11px] text-slate-500 font-medium truncate">{roleLabel}</p>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={handleLogout}
          title={isCompact ? 'Cerrar sesión' : undefined}
          className={`w-full flex items-center ${
            isCompact ? 'justify-center px-2' : 'gap-3 px-3.5'
          } py-2.5 rounded-xl text-rose-700 hover:bg-rose-50 transition-colors text-xs font-semibold min-h-[42px] cursor-pointer`}
          aria-label="Cerrar sesión en CliniTech"
        >
          <span className="material-symbols-outlined text-[20px] text-rose-600" aria-hidden="true">
            logout
          </span>
          {!isCompact && <span>Cerrar sesión</span>}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Sidebar fijo en Desktop */}
      <aside
        aria-label="Barra lateral de escritorio"
        className={`fixed left-0 top-0 h-screen bg-slate-100/95 border-r border-slate-200 z-30 hidden md:block transition-[width] duration-200 ${
          collapsed ? 'w-[76px]' : 'w-[260px]'
        }`}
      >
        {renderNavContent(collapsed)}
      </aside>

      {/* Sidebar móvil (Off-canvas drawer con backdrop) */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Menú móvil"
        >
          <div
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-xs animate-modal-backdrop"
            onClick={onClose}
            aria-hidden="true"
          />

          <div className="relative w-[280px] max-w-[85vw] bg-slate-100 h-full shadow-2xl z-10 animate-in slide-in-from-left">
            {renderNavContent(false)}
          </div>
        </div>
      )}
    </>
  );
}
