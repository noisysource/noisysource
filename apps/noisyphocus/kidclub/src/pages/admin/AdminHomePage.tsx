import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useAdminData } from './subscriptions/useAdminData';
import { homeSummary, greeting, waitedSince } from './home/summary';
import { useBrand, useFeatures } from '../../contexts/TenantContext';
import { FEATURES, SERVICE_FEATURES, hasFeature, FeatureId } from '@shared/lib/features';

const eur = (n: number) => n.toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' });
const plural = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

function Stat({ tint, icon, label, value, note, to }: { tint: string; icon: string; label: string; value: string; note: string; to: string }) {
  return (
    <Link to={to} className="kc-card flex items-center gap-4 p-5 transition-colors hover:border-kc-blue">
      <span className={`kc-tile h-14 w-14 text-2xl ${tint}`} aria-hidden>{icon}</span>
      <span className="min-w-0">
        <span className="block text-sm font-bold text-kc-text">{label}</span>
        <span className="block font-display text-2xl font-semibold text-kc-ink">{value}</span>
        <span className="block text-xs text-gray-500">{note}</span>
      </span>
    </Link>
  );
}

/**
 * The admin's first page: what needs an answer today, and how the company stands.
 * It reads what the families page reads (useAdminData) and changes nothing;
 * answering an enrolment is done in "Famílias e inscrições".
 */
export default function AdminHomePage() {
  const brand = useBrand();
  const { state } = useFeatures();
  const on = (f: FeatureId) => hasFeature(state, f);
  const { items, bills, isLoading, error } = useAdminData();
  const now = useMemo(() => new Date(), []);
  const s = useMemo(() => homeSummary(items, bills, now), [items, bills, now]);
  const today = now.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' });
  const month = now.toLocaleDateString('pt-PT', { month: 'long' });

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-kc-text first-letter:uppercase">{today}</p>
          <h1 className="text-3xl text-kc-ink">{greeting(now)}, equipa!</h1>
        </div>
        <Link to="/admin/subscriptions" className="kc-btn">Famílias e inscrições</Link>
      </div>

      {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">Não conseguimos carregar os dados. Tente outra vez daqui a pouco.</p>}
      {isLoading ? <p className="text-sm text-kc-text">Só um momento…</p> : !error && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Stat tint="bg-kc-sand" icon="⏳" label="Famílias à espera" value={String(s.waitingFamilies)} to="/admin/subscriptions"
              note={s.waiting.length ? `o pedido mais antigo é de ${waitedSince(s.waiting[0].createdAt, now)}` : 'ninguém à espera de resposta'} />
            <Stat tint="bg-kc-mint" icon="💶" label={`Por receber em ${month}`} value={eur(s.owedThisMonth)} to="/admin/billing"
              note={`${s.owedFamilies ? `de ${plural(s.owedFamilies, 'família', 'famílias')}` : 'tudo recebido este mês'}${s.overdue ? ` · ${plural(s.overdue, 'mensalidade em atraso', 'mensalidades em atraso')}` : ''}`} />
            {on('transport') && <Stat tint="bg-kc-tint" icon="🚐" label="Crianças no transporte" value={String(s.transportChildren)} to="/admin/transportes" note="com inscrição ativa" />}
            {on('study_room') && <Stat tint="bg-kc-lilac" icon="📖" label="Na sala de estudo" value={String(s.studyChildren)} to="/admin/study-room-planner" note="com inscrição ativa" />}
          </div>

          <section className="kc-card overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 py-4">
              <h2 className="text-lg text-kc-ink">
                {s.waiting.length ? `${plural(s.waitingFamilies, 'família', 'famílias')} à espera de resposta` : 'Ninguém à espera de resposta'}
              </h2>
              {s.waiting.length > 0 && <Link to="/admin/subscriptions" className="shrink-0 text-sm font-bold text-kc-blue hover:underline">Responder</Link>}
            </div>
            {s.waiting.length === 0
              ? <p className="border-t border-kc-divider px-5 py-4 text-sm text-kc-text">Quando uma família pedir uma inscrição, aparece aqui.</p>
              : (
                <ul>
                  {s.waiting.slice(0, 6).map((i) => (
                    <li key={`${i._type}:${i.id}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-kc-divider px-5 py-3">
                      <div className="min-w-0">
                        <p className="font-bold text-kc-ink">{i.contactName || i.childName}</p>
                        <p className="text-sm text-kc-text">
                          {i._type === 'transport' ? 'Transporte escolar' : 'Sala de estudo'} · {i.childName} · <span className="text-gray-500">{waitedSince(i.createdAt, now)}</span>
                        </p>
                      </div>
                      <p className="shrink-0 text-sm"><span className="font-display text-base font-semibold text-kc-ink">{eur((i._type === 'transport' ? i.monthlyFee : i.monthlyPrice) ?? 0)}</span> <span className="text-kc-text">por mês</span></p>
                    </li>
                  ))}
                  {s.waiting.length > 6 && <li className="border-t border-kc-divider px-5 py-3 text-sm text-kc-text">e mais {s.waiting.length - 6}.</li>}
                </ul>
              )}
          </section>

          <section className="kc-card p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg text-kc-ink">O que {brand.shortName} oferece</h2>
              <Link to="/admin/funcionalidades" className="shrink-0 text-sm font-bold text-kc-blue hover:underline">Gerir</Link>
            </div>
            <ul className="mt-3 flex flex-wrap gap-2">
              {SERVICE_FEATURES.map((f) => (
                <li key={f} className={`kc-badge ${on(f) ? 'kc-badge-ok' : 'kc-badge-off'}`}>{FEATURES[f].label} · {on(f) ? 'ligado' : 'desligado'}</li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
