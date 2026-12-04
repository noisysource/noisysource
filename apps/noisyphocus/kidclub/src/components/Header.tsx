import { useUser } from '@shared/hooks';
import { useNavigate, Link } from 'react-router-dom';
import { logout } from '@shared/firebase/auth';
import { auth } from '../lib/firebase';
import { isTenantStaff } from '@shared/lib/tenant';
import { TENANT_ID } from '../lib/tenant';
import { useBrand } from '../contexts/TenantContext';

interface HeaderProps {
  onMenuClick?: () => void;
}

export default function Header({ onMenuClick }: HeaderProps) {
  const user = useUser();
  const navigate = useNavigate();
  const brand = useBrand();

  const handleLogout = async () => {
    await logout(auth);
    navigate('/');
  };

  return (
    <header className="px-4 py-3 bg-kc-blue text-white flex justify-between items-center shrink-0 rounded-b-3xl md:rounded-none">
      <div className="flex items-center gap-3 min-w-0">
        {onMenuClick && (
          <button
            onClick={onMenuClick}
            className="md:hidden p-2 -ml-2 rounded-full text-white hover:bg-white/15 transition-colors"
            aria-label="Abrir menu"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
        )}
        <Link to="/" className="flex items-center gap-2 min-w-0 font-display text-lg font-semibold text-white">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-kc-dot" aria-hidden />
          <span className="truncate">{brand.name}</span>
        </Link>
      </div>

      {user ? (
        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden sm:block text-sm text-blue-100 max-w-[160px] truncate">{user.name || user.email}</span>
          {isTenantStaff(user, TENANT_ID) && (
            <button
              onClick={() => navigate('/admin')}
              className="text-xs font-bold bg-white/15 text-white px-3 py-1.5 rounded-full hover:bg-white/25"
            >
              Admin
            </button>
          )}
          <button
            onClick={handleLogout}
            className="text-xs font-bold bg-white/15 text-white px-3 py-1.5 rounded-full hover:bg-white/25"
          >
            Sair
          </button>
        </div>
      ) : (
        <Link
          to="/login"
          className="text-sm font-bold bg-kc-card text-kc-blue px-4 py-1.5 rounded-full hover:bg-kc-tint"
        >
          Entrar
        </Link>
      )}
    </header>
  );
}
