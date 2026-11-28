// src/components/TopBar.jsx
import { useLocation } from 'react-router-dom';

function getPageTitle(pathname, role) {
  if (role === 'PACIENTE') {
    if (pathname === '/appointments') return 'Mis Citas Médicas';
    if (pathname === '/history') return 'Mi Historial Clínico';
  }
  if (role === 'MEDICO') {
    if (pathname === '/dashboard') return 'Consultorio y Atención Médica';
    if (pathname === '/appointments') return 'Mi Agenda de Consultas';
    if (pathname === '/history') return 'Ficha Clínica y Diagnóstico';
  }

  const routeNames = {
    '/dashboard': 'Panel de Control y Triaje',
    '/appointments': 'Citas Médicas',
    '/history': 'Admisión y Ficha Clínica',
    '/ai-assistant': 'Asistencia IA',
    '/doctors': 'Gestión Médica y Especialidades',
    '/users': 'Gestión de Usuarios y Accesos',
    '/reports': 'Informes y Estadísticas',
    '/audit': 'Bitácora de Auditoría',
  };

  return routeNames[pathname] || 'CliniTech';
}

export default function TopBar({ sidebarCollapsed = false, onOpenMobileMenu = () => {} }) {
  const location = useLocation();
  const user = JSON.parse(localStorage.getItem('clinitech_user') || '{}');
  const currentTitle = getPageTitle(location.pathname, user.role);

  const todayFormatted = new Intl.DateTimeFormat('es-PE', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(new Date());

  return (
    <header
      className={`fixed top-0 right-0 w-full z-20 bg-white/95 backdrop-blur-md h-16 px-4 sm:px-6 flex justify-between items-center border-b border-slate-200/80 shadow-2xs transition-[width] duration-200 ${
        sidebarCollapsed ? 'md:w-[calc(100%-76px)]' : 'md:w-[calc(100%-260px)]'
      }`}
    >
      {/* Botón menú móvil + Título de sección activa */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Abrir menú de navegación"
          className="md:hidden w-10 h-10 flex items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
        >
          <span className="material-symbols-outlined text-[24px]">menu</span>
        </button>

        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-semibold text-slate-400 hidden sm:inline shrink-0">
            CliniTech /
          </span>
          <h2 className="text-sm sm:text-base font-bold text-slate-800 tracking-tight truncate">
            {currentTitle}
          </h2>
        </div>
      </div>

      {/* Fecha actual + estado del sistema */}
      <div className="flex items-center gap-3 shrink-0">
        <span className="hidden lg:inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 capitalize">
          <span className="material-symbols-outlined text-[16px] text-slate-400" aria-hidden="true">
            calendar_today
          </span>
          {todayFormatted}
        </span>

        <div
          className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200/80 text-emerald-800 text-xs font-semibold"
          title="Plataforma clínica operativa"
        >
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
          <span className="hidden sm:inline">Sistema activo</span>
          <span className="sm:hidden">Activo</span>
        </div>
      </div>
    </header>
  );
}
