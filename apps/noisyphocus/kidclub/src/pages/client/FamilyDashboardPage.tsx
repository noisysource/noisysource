import { useState, useEffect } from 'react';
import { useUser } from '@shared/hooks';
import { Family, Child, StudyRoomEntry, TransportationSubscription } from '@shared/models';
import { Link } from 'react-router-dom';
import { familyService } from '../../services/familyService';
import { useBrand } from '../../contexts/TenantContext';

interface ChildWithSubs {
  child: Child;
  study: StudyRoomEntry[];
  transport: TransportationSubscription[];
}

const STATUS_LABEL: Record<string, string> = {
  active: 'Ativo', pending: 'Pendente', cancelled: 'Cancelado',
};
const STATUS_CLASS: Record<string, string> = {
  active: 'kc-badge-ok',
  pending: 'kc-badge-wait',
  cancelled: 'kc-badge-off',
};
const isActive = (s: string) => s === 'active';
const isPending = (s: string) => s === 'pending';
const isCancelled = (s: string) => s === 'cancelled';

export default function FamilyDashboardPage() {
  const brand = useBrand();
  const user = useUser();
  const [family, setFamily] = useState<Family | null>(null);
  const [childData, setChildData] = useState<ChildWithSubs[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const fam = await familyService.getOrCreateFamily(
          user.uid,
          user.name || user.email?.split('@')[0] || 'Utilizador',
          user.email || ''
        );
        setFamily(fam);

        const children = await familyService.getFamilyChildren(fam.id, false, user.uid);
        const withSubs = await Promise.all(
          children.map(async child => {
            try {
              const { study, transport } = await familyService.getChildSubscriptions(child.id, user.uid);
              return { child, study, transport };
            } catch {
              return { child, study: [], transport: [] };
            }
          })
        );
        setChildData(withSubs);
      } catch (err: any) {
        console.error('Dashboard load error:', err);
        setError(err?.message || 'Erro ao carregar dados.');
      } finally {
        setIsLoading(false);
      }
    };
    load();
  }, [user]);

  if (isLoading) {
    return <div className="flex justify-center items-center h-64 text-gray-500">A carregar...</div>;
  }

  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-lg p-6 text-sm text-red-700">
        <p className="font-semibold mb-1">Erro ao carregar dashboard</p>
        <p>{error}</p>
      </div>
    );
  }

  const totalMonthly = childData.reduce((sum, { study, transport }) =>
    sum +
    study.filter(s => !isCancelled(s.status ?? '')).reduce((s, x) => s + (x.monthlyPrice ?? 0), 0) +
    transport.filter(t => !isCancelled(t.status ?? '')).reduce((s, x) => s + (x.monthlyFee ?? 0), 0),
    0
  );

  const activeCount = childData.reduce((sum, { study, transport }) =>
    sum + study.filter(s => isActive(s.status ?? '')).length + transport.filter(t => isActive(t.status ?? '')).length,
    0
  );

  const pendingCount = childData.reduce((sum, { study, transport }) =>
    sum + study.filter(s => isPending(s.status ?? '')).length + transport.filter(t => isPending(t.status ?? '')).length,
    0
  );

  return (
    <div className="space-y-6">
      {/* Header card */}
      <div className="bg-kc-blue text-white p-6 rounded-3xl">
        <h1 className="text-2xl mb-1">Olá, {family?.primaryContact.name.split(' ')[0]}!</h1>
        <p className="text-blue-100 text-sm mb-5">A sua família em {brand.name}</p>
        <div className="grid grid-cols-3 gap-2 sm:gap-4">
          <div className="bg-white/10 rounded-2xl p-3 sm:p-4">
            <p className="text-xs sm:text-sm opacity-90 mb-1">Mensalidade total</p>
            <p className="font-display text-xl sm:text-3xl font-semibold">€{totalMonthly.toFixed(2)}</p>
          </div>
          <div className="bg-white/10 rounded-2xl p-3 sm:p-4">
            <p className="text-xs sm:text-sm opacity-90 mb-1">Crianças</p>
            <p className="font-display text-xl sm:text-3xl font-semibold">{childData.length}</p>
          </div>
          <div className="bg-white/10 rounded-2xl p-3 sm:p-4">
            <p className="text-xs sm:text-sm opacity-90 mb-1">Inscrições ativas</p>
            <p className="font-display text-xl sm:text-3xl font-semibold">{activeCount}</p>
          </div>
        </div>
      </div>

      {/* Pending approvals notice */}
      {pendingCount > 0 && (
        <div className="rounded-2xl p-4 flex items-center gap-3" style={{ background: '#F8EBCF', color: '#6B4A05' }}>
          <span className="text-xl" aria-hidden>⏳</span>
          <div>
            <p className="font-bold">
              {pendingCount} {pendingCount === 1 ? 'inscrição pendente' : 'inscrições pendentes'} de aprovação
            </p>
            <p className="text-sm">Enviamos-lhe um email assim que forem confirmadas.</p>
          </div>
        </div>
      )}

      {/* Children */}
      <div>
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-xl">Os seus miúdos</h2>
          <Link
            to="/client/children"
            className="kc-btn"
          >
            + Adicionar criança
          </Link>
        </div>

        {childData.length === 0 ? (
          <div className="kc-card p-8 text-center">
            <p className="text-kc-text mb-4">Ainda não há crianças por aqui. Vamos começar?</p>
            <Link
              to="/client/children"
              className="kc-btn"
            >
              Adicionar primeira criança
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {childData.map(({ child, study, transport }) => {
              const monthly =
                study.filter(s => !isCancelled(s.status ?? '')).reduce((s, x) => s + (x.monthlyPrice ?? 0), 0) +
                transport.filter(t => !isCancelled(t.status ?? '')).reduce((s, x) => s + (x.monthlyFee ?? 0), 0);

              const allSubs = [
                ...study.map(s => ({ id: s.id, subType: 'study' as const, type: 'Sala de Estudo', status: s.status ?? '', price: s.monthlyPrice, clientReviewPending: (s as any).clientReviewPending === true })),
                ...transport.map(t => ({ id: t.id, subType: 'transport' as const, type: 'Transporte', status: t.status ?? '', price: t.monthlyFee, clientReviewPending: (t as any).clientReviewPending === true })),
              ];

              return (
                <div key={child.id} className="kc-card p-5">
                  <div className="flex justify-between items-start mb-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="kc-tile bg-kc-sand font-display text-lg font-semibold text-[#6B4A05]" aria-hidden>{child.firstName.charAt(0).toUpperCase()}</span>
                      <div className="min-w-0">
                      <h3 className="text-lg">{child.firstName} {child.lastName}</h3>
                      {child.schoolName && (
                        <p className="text-sm text-gray-500">{child.schoolName} · {child.schoolYear}</p>
                      )}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2 mb-4">
                    {allSubs.length === 0 ? (
                      <p className="text-sm text-gray-500">Ainda sem inscrições</p>
                    ) : (
                      allSubs.map((sub, i) => (
                        <div key={i} className="text-sm space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-gray-700">{sub.type}</span>
                            <div className="flex items-center gap-2">
                              {!isCancelled(sub.status) && (
                                <span className="text-gray-600">€{(sub.price ?? 0).toFixed(2)}/mês</span>
                              )}
                              <span className={`kc-badge ${STATUS_CLASS[sub.status] ?? 'kc-badge-off'}`}>
                                {STATUS_LABEL[sub.status] ?? sub.status}
                              </span>
                            </div>
                          </div>
                          {sub.clientReviewPending && (
                            <Link
                              to={`/client/${sub.subType === 'transport' ? 'transport' : 'study'}/${sub.id}`}
                              className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-purple-700 bg-purple-50 border border-purple-200 rounded-lg px-3 py-1.5 hover:bg-purple-100 transition-colors w-fit"
                            >
                              ✅ Inscrição foi alterada — confirme aqui
                            </Link>
                          )}
                        </div>
                      ))
                    )}
                  </div>

                  <div className="pt-4 border-t border-kc-divider flex justify-between items-center">
                    <span className="font-display text-lg font-semibold">€{monthly.toFixed(2)}/mês</span>
                    <Link
                      to={`/client/children/${child.id}`}
                      className="text-kc-blue text-sm font-bold hover:underline"
                    >
                      Ver detalhes →
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Quick actions */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link to="/client/children" className="kc-card p-5 flex items-center gap-4 hover:border-kc-blue transition-colors">
          <div className="kc-tile bg-kc-sand text-2xl" aria-hidden>👧</div>
          <div>
          <div className="font-bold text-sm">Os seus miúdos</div>
          <div className="text-xs text-gray-500 mt-1">Crianças e inscrições</div>
          </div>
        </Link>
        <Link to="/client/payments" className="kc-card p-5 flex items-center gap-4 hover:border-kc-blue transition-colors">
          <div className="kc-tile bg-kc-mint text-2xl" aria-hidden>💳</div>
          <div>
          <div className="font-bold text-sm">Pagamentos</div>
          <div className="text-xs text-gray-500 mt-1">Mensalidades, pagamentos e faturas</div>
          </div>
        </Link>
        <Link to="/client/account" className="kc-card p-5 flex items-center gap-4 hover:border-kc-blue transition-colors">
          <div className="kc-tile bg-kc-lilac text-2xl" aria-hidden>👤</div>
          <div>
          <div className="font-bold text-sm">A minha conta</div>
          <div className="text-xs text-gray-500 mt-1">Dados de faturação e NIF</div>
          </div>
        </Link>
      </div>
    </div>
  );
}
