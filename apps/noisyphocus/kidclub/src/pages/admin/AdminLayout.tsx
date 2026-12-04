import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Header from '../../components/Header';
import Sidebar from '../../components/admin/Sidebar';

export default function AdminLayout() {
  // On a phone or a small tablet the menu is a drawer, opened from the header.
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setMenuOpen(false), [pathname]);

  return (
    <div className="flex flex-col h-screen overflow-hidden">
      <Header onMenuClick={() => setMenuOpen(true)} />
      <div className="flex flex-1 min-h-0">
        <div className="hidden md:flex">
          <Sidebar />
        </div>
        {menuOpen && (
          <div className="md:hidden fixed inset-0 z-40 flex">
            <div className="absolute inset-0 bg-[#17202A]/50" onClick={() => setMenuOpen(false)} />
            <div className="relative z-50 flex h-full overflow-hidden rounded-r-3xl">
              <Sidebar />
            </div>
          </div>
        )}
        <main className="flex-1 min-w-0 min-h-0 overflow-y-auto overflow-x-hidden p-4 md:p-6 bg-kc-ground">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
