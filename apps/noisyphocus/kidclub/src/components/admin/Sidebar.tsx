import { Link, NavLink } from 'react-router-dom';
import { useUser } from '@shared/hooks';
import SidebarSection from './SidebarSection';
import { useBrand, useFeatures } from '../../contexts/TenantContext';
import { hasFeature, type FeatureId } from '@shared/lib/features';

function SidebarNavLink({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        `block py-2 px-4 rounded-md transition-colors duration-200 ${isActive ? 'bg-blue-100 text-blue-600' : 'text-gray-700 hover:bg-gray-100'}`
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
    <aside className="w-64 bg-white border-r border-gray-200 p-4 font-[Fredoka]">
      <div className="mb-8 text-center">
        <h1 className="text-2xl font-bold text-gray-800">{brand.shortName}</h1>
        <p className="text-sm text-gray-500">Painel de Administração</p>
      </div>
      <nav className="space-y-4">
        {user.roles?.owner && (
          <Link to="/plataforma" className="block py-2 px-4 rounded-md bg-amber-50 text-amber-900 text-sm font-medium hover:bg-amber-100">
            🏢 Empresas (plataforma)
          </Link>
        )}
        <SidebarSection title="📋 Inscrições" defaultOpen>
          <SidebarNavLink to="/admin/subscriptions">👨‍👩‍👧 Famílias e inscrições</SidebarNavLink>
        </SidebarSection>

        {on('parties') && <SidebarSection title="🎉 Festas">
          {on('parties') && <SidebarNavLink to="/admin/parties">🎈 Reservas</SidebarNavLink>}
          {on('parties') && <SidebarNavLink to="/admin/party-config">🛠️ Configuração</SidebarNavLink>}
        </SidebarSection>}

        {(on('camps') || on('events')) && <SidebarSection title="🏕️ Campos e eventos">
          {on('camps') && <SidebarNavLink to="/admin/camps">🏕️ Campos</SidebarNavLink>}
          {on('events') && <SidebarNavLink to="/admin/eventos">🎃 Eventos pontuais</SidebarNavLink>}
        </SidebarSection>}

        <SidebarSection title="⚙️ Configuração">
          {on('financial_summary') && <SidebarNavLink to="/admin/financial-summary">📊 Resumo Financeiro</SidebarNavLink>}
          {on('discounts') && <SidebarNavLink to="/admin/config/descontos">🏷️ Descontos</SidebarNavLink>}
          {on('study_room') && <SidebarNavLink to="/admin/study-room-planner">📖 Planeador — Sala de Estudo</SidebarNavLink>}
          {on('transport') && <SidebarNavLink to="/admin/transportes">🚐 Transportes</SidebarNavLink>}
        </SidebarSection>

        <SidebarSection title="⚙️ Operações">
          <SidebarNavLink to="/admin/calendar">📅 Calendário</SidebarNavLink>
          <SidebarNavLink to="/admin/billing">💶 Cobranças</SidebarNavLink>
          {on('email') && <SidebarNavLink to="/admin/email-center">✉️ Email Center</SidebarNavLink>}
        </SidebarSection>

        {on('staff') && <SidebarSection title="👥 Recursos Humanos">
          {on('staff') && <SidebarNavLink to="/admin/hr">👥 Colaboradores</SidebarNavLink>}
        </SidebarSection>}

        <SidebarSection title="🛠️ Admin">
          <SidebarNavLink to="/admin/funcionalidades">🧩 Funcionalidades</SidebarNavLink>
          <SidebarNavLink to="/admin/data-management">🗄️ Gestão de Dados</SidebarNavLink>
          <SidebarNavLink to="/admin/client-errors">🚨 Erros dos clientes</SidebarNavLink>
        </SidebarSection>
      </nav>
    </aside>
  );
}
