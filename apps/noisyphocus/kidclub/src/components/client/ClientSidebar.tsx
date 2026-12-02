import { Link, useLocation } from 'react-router-dom';
import { hasFeature, type FeatureId } from '@shared/lib/features';
import { useFeatures } from '../../contexts/TenantContext';

interface ClientSidebarProps {
  open: boolean;
  onClose: () => void;
}

export default function ClientSidebar({ open, onClose }: ClientSidebarProps) {
  const location = useLocation();
  const features = useFeatures().state;
  const on = (f: FeatureId) => hasFeature(features, f);

  const isActive = (path: string) =>
    location.pathname === path || location.pathname.startsWith(path + '/');

  const linkClass = (path: string) => {
    const base = 'flex items-center gap-2 py-2 px-3 rounded-xl transition-colors text-sm';
    return isActive(path)
      ? `${base} bg-kc-active text-white font-bold`
      : `${base} text-[#E6EEF7] hover:bg-white/10`;
  };

  const navLinks = (onClick?: () => void) => (
    <nav className="space-y-1 flex-1">
      <Link to="/client" onClick={onClick} className={linkClass('/client')}>
        <span>🏠</span> Início
      </Link>
      {/* Second in the list, not buried under a child: cancelling a day is the
          most frequent thing a parent comes here to do, and it used to take
          four screens. */}
      <Link to="/client/calendar" onClick={onClick} className={linkClass('/client/calendar')}>
        <span>📅</span> Calendário
      </Link>

      <div className="pt-3 pb-1">
        <p className="text-sm font-bold text-[#A9BDD3] px-3">Crianças</p>
      </div>
      <Link to="/client/children" onClick={onClick} className={linkClass('/client/children')}>
        <span>👧</span> Crianças e inscrições
      </Link>
      {on('parties') && (
        <Link to="/client/parties" onClick={onClick} className={linkClass('/client/parties')}>
          <span>🎈</span> Festas
        </Link>
      )}
      {on('camps') && (
        <Link to="/client/camps" onClick={onClick} className={linkClass('/client/camps')}>
          <span>🏕️</span> Campos
        </Link>
      )}
      {on('events') && (
        <Link to="/eventos" onClick={onClick} className={linkClass('/eventos')}>
          <span>🎃</span> Eventos
        </Link>
      )}

      <div className="pt-3 pb-1">
        <p className="text-sm font-bold text-[#A9BDD3] px-3">Pagamentos</p>
      </div>
      <Link to="/client/payments" onClick={onClick} className={linkClass('/client/payments')}>
        <span>💳</span> Pagamentos
      </Link>

      <div className="pt-3 pb-1">
        <p className="text-sm font-bold text-[#A9BDD3] px-3">Conta</p>
      </div>
      <Link to="/explorar" onClick={onClick} className={linkClass('/explorar')}>
        <span>🔎</span> Comparar empresas
      </Link>
      <Link to="/client/account" onClick={onClick} className={linkClass('/client/account')}>
        <span>👤</span> A minha conta
      </Link>
    </nav>
  );

  const tab = (path: string, label: string, icon: string, exact = false) => {
    const active = exact ? location.pathname === path : isActive(path);
    return (
      <Link to={path} aria-current={active ? 'page' : undefined}
        className={`flex flex-1 flex-col items-center gap-0.5 rounded-2xl py-1.5 text-xs font-bold ${active ? 'bg-kc-tint text-kc-deep' : 'text-kc-text'}`}>
        <span className="text-lg leading-none" aria-hidden>{icon}</span>
        {label}
      </Link>
    );
  };

  return (
    <>
      {/* Phone: the four things a parent opens most, always one thumb away.
          Everything else is in the menu (the button in the header). */}
      <nav aria-label="Principal"
        className="md:hidden fixed inset-x-0 bottom-0 z-30 flex gap-1 border-t border-kc-line bg-kc-card px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))]">
        {tab('/client', 'Início', '🏠', true)}
        {tab('/client/children', 'Crianças', '👧')}
        {tab('/client/payments', 'Pagamentos', '💳')}
        {tab('/client/account', 'Conta', '👤')}
      </nav>

      {/* Desktop: direct flex child, identical to original committed structure */}
      <aside className="hidden md:flex flex-col w-56 bg-kc-deep text-white p-4 shrink-0">
        <div className="mb-6">
          <h2 className="font-display text-base font-medium text-white">A sua família</h2>
        </div>
        {navLinks()}
      </aside>

      {/* Mobile: slide-in drawer with backdrop */}
      <div className={`fixed inset-0 z-40 md:hidden transition-opacity duration-200 ${open ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'}`}>
        <div className="absolute inset-0 bg-[#17202A]/50" onClick={onClose} />
        <div className={`absolute inset-y-0 left-0 transform transition-transform duration-200 ${open ? 'translate-x-0' : '-translate-x-full'}`}>
          <aside className="w-64 bg-kc-deep text-white flex flex-col p-4 h-full rounded-r-3xl">
            <div className="mb-6 flex items-center justify-between">
              <h2 className="font-display text-base font-medium text-white">A sua família</h2>
              <button
                onClick={onClose}
                className="text-[#A9BDD3] hover:text-white p-1 rounded-full"
                aria-label="Fechar menu"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            {navLinks(onClose)}
          </aside>
        </div>
      </div>
    </>
  );
}
