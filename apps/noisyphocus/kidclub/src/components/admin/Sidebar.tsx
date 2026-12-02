import { Link, NavLink } from 'react-router-dom';
import { useUser } from '@shared/hooks';
import SidebarSection from './SidebarSection';
import { useBrand, useFeatures } from '../../contexts/TenantContext';
import { hasFeature, type FeatureId } from '@shared/lib/features';

function SidebarNavLink({ to, children, end }: { to: string; children: React.ReactNode; end?: boolean }) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        `block py-2 px-3 rounded-xl text-sm transition-colors duration-200 ${isActive ? 'bg-kc-active text-white font-bold' : 'text-[#E6EEF7] hover:bg-white/10'}`
      }
    >
      {children}
    </NavLink>
  );
}

export default function Sidebar() {
  const brand = useBrand();
  const features = useFeatures().state;
  const on = (f: FeatureId) => hasFeature(features, f);
  const user = useUser();

  if (!user) return null;

  return (
    <aside className="w-64 shrink-0 overflow-y-auto bg-kc-deep p-4">
      <div className="mb-6 px-3">
        <h1 className="flex items-center gap-2 text-xl font-semibold text-white">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-kc-dot" aria-hidden />
          {brand.shortName}
        </h1>
        <p className="mt-0.5 text-sm text-[#A9BDD3]">A gerir a empresa</p>
      </div>
      <nav className="space-y-3">
        {user.roles?.owner && (
          <Link to="/plataforma" className="block py-2 px-3 rounded-xl bg-kc-sand text-[#6B4A05] text-sm font-bold hover:brightness-95">
            🏢 Empresas (plataforma)
          </Link>
        )}
        <SidebarNavLink to="/admin" end>☀️ Hoje</SidebarNavLink>
        <SidebarSection title="Inscrições" defaultOpen>
          <SidebarNavLink to="/admin/subscriptions">👨‍👩‍👧 Famílias e inscrições</SidebarNavLink>
        </SidebarSection>

        {on('parties') && <SidebarSection title="Festas">
          {on('parties') && <SidebarNavLink to="/admin/parties">🎈 Reservas</SidebarNavLink>}
          {on('parties') && <SidebarNavLink to="/admin/party-config">🛠️ Configuração</SidebarNavLink>}
        </SidebarSection>}

        {(on('camps') || on('events')) && <SidebarSection title="Campos e eventos">
          {on('camps') && <SidebarNavLink to="/admin/camps">🏕️ Campos</SidebarNavLink>}
          {on('events') && <SidebarNavLink to="/admin/eventos">🎃 Eventos pontuais</SidebarNavLink>}
        </SidebarSection>}

        <SidebarSection title="Configuração">
          {on('financial_summary') && <SidebarNavLink to="/admin/financial-summary">📊 Resumo Financeiro</SidebarNavLink>}
          {on('discounts') && <SidebarNavLink to="/admin/config/descontos">🏷️ Descontos</SidebarNavLink>}
          {on('study_room') && <SidebarNavLink to="/admin/study-room-planner">📖 Planeador — Sala de Estudo</SidebarNavLink>}
          {on('transport') && <SidebarNavLink to="/admin/transportes">🚐 Transportes</SidebarNavLink>}
        </SidebarSection>

        <SidebarSection title="Dia a dia">
          <SidebarNavLink to="/admin/calendar">📅 Calendário</SidebarNavLink>
          <SidebarNavLink to="/admin/billing">💶 Cobranças</SidebarNavLink>
          {on('email') && <SidebarNavLink to="/admin/email-center">✉️ Email Center</SidebarNavLink>}
        </SidebarSection>

        {on('staff') && <SidebarSection title="Equipa">
          {on('staff') && <SidebarNavLink to="/admin/hr">👥 Colaboradores</SidebarNavLink>}
        </SidebarSection>}

        <SidebarSection title="Definições">
          <SidebarNavLink to="/admin/funcionalidades">🧩 Funcionalidades</SidebarNavLink>
          <SidebarNavLink to="/admin/data-management">🗄️ Gestão de Dados</SidebarNavLink>
          <SidebarNavLink to="/admin/client-errors">🚨 Erros dos clientes</SidebarNavLink>
        </SidebarSection>
      </nav>
    </aside>
  );
}
