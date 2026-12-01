import { useEffect, useMemo, useState } from 'react';
import { collection, doc, getDoc, getDocs } from 'firebase/firestore';
import { Link } from 'react-router-dom';
import type { PartyConfig, StudyCenterConfig, TransportationConfig } from '@shared/models';
import { ARCOIRIS_BRAND, brandFrom, DEFAULT_TENANT, isTenantId, type TenantBrand } from '@shared/lib/tenant';
import { FEATURES, SERVICE_FEATURES, featureState, hasFeature, type FeatureId, type FeatureState } from '@shared/lib/features';
import { db } from '../../lib/firebase';
import { tenantHrefFromHere } from '../../lib/tenant';
import { byPrice, partyFrom, studyMonthly, transportMonthly, type Priced } from '../../lib/compare';
import { useBrand } from '../../contexts/TenantContext';

// /explorar: a signed-in parent says what they need and sees every company
// that offers it, each with its price, worked out from that company's own
// settings (lib/compare.ts). Choosing one opens that company's own sign-up,
// where the parent can reuse the details they already gave another company.
//
// The list is the same whoever owns a company: every active company that has
// the service on, priced before unpriced, cheapest first, then by name.
// A company's price here is before its discounts and is confirmed by it.

interface Company { brand: TenantBrand; features: FeatureState }
interface Row { name: string; company: Company; note: string; oneOff: number; unit: string }

const SERVICE_ICON: Record<string, string> = { transport: '🚐', study_room: '📖', parties: '🎈', camps: '🏕️', events: '🎃' };
/** Where a parent continues inside the chosen company. */
const CONTINUE_PATH: Record<string, string> = {
  transport: '/client/children', study_room: '/client/children', parties: '/client/parties/new', camps: '/client/camps', events: '/eventos',
};

const eur = (n: number) => n.toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' });
const card = 'bg-white rounded-2xl border border-gray-200 p-5';
const input = 'w-full border border-gray-300 rounded-lg px-3 py-2 text-base';

async function loadCompanies(): Promise<Company[]> {
  const snap = await getDocs(collection(db, 'tenants'));
  const arcoiris = snap.docs.find((d) => d.id === DEFAULT_TENANT);
  const list: Company[] = [{ brand: ARCOIRIS_BRAND, features: featureState(arcoiris?.data(), true) }];
  for (const d of snap.docs) {
    if (d.id === DEFAULT_TENANT || !isTenantId(d.id)) continue;
    const brand = brandFrom(d.id, d.data());
    if (brand.active) list.push({ brand, features: featureState(d.data(), false) });
  }
  return list;
}

const config = async <T,>(tenantId: string, id: string): Promise<T | null> => {
  const snap = await getDoc(doc(db, '_apps', tenantId, 'config', id));
  return snap.exists() ? (snap.data() as T) : null;
};

export default function ExplorePage() {
  const here = useBrand();
  const [companies, setCompanies] = useState<Company[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [service, setService] = useState<FeatureId | null>(null);
  const [children, setChildren] = useState(1);
  const [daysPerWeek, setDaysPerWeek] = useState(5);
  const [tripsPerDay, setTripsPerDay] = useState<1 | 2>(2);
  const [rows, setRows] = useState<Priced<Row>[] | null>(null);

  useEffect(() => { loadCompanies().then(setCompanies, () => setLoadError(true)); }, []);

  const offered = useMemo(
    () => SERVICE_FEATURES.filter((s) => (companies ?? []).some((c) => hasFeature(c.features, s))),
    [companies],
  );

  // Prices: each company's own settings, read when the request changes.
  useEffect(() => {
    if (!service || !companies) return;
    let live = true;
    setRows(null);
    const offering = companies.filter((c) => hasFeature(c.features, service));
    Promise.all(offering.map(async (company): Promise<Priced<Row>> => {
      const base = { name: company.brand.name, company, oneOff: 0, unit: 'por mês' };
      try {
        if (service === 'transport') {
          const price = transportMonthly(await config<TransportationConfig>(company.brand.id, 'transportation'), { children, daysPerWeek, tripsPerDay });
          return { item: { ...base, note: price == null ? 'Esta empresa ainda não publicou o preço.' : `${children * daysPerWeek * tripsPerDay} viagens por semana, num mês de 4 semanas` }, price };
        }
        if (service === 'study_room') {
          const price = studyMonthly(await config<StudyCenterConfig>(company.brand.id, 'studyCenter'), { children, daysPerWeek });
          return { item: { ...base, oneOff: price?.oneOff ?? 0, note: price == null ? 'Esta empresa ainda não publicou o preço.' : `${daysPerWeek} ${daysPerWeek === 1 ? 'dia' : 'dias'} por semana` }, price: price?.monthly ?? null };
        }
        if (service === 'parties') {
          const from = partyFrom(await config<PartyConfig>(company.brand.id, 'party'));
          return { item: { ...base, unit: '+ IVA, desde', note: from ? `${from.name}, até ${from.includedKids} crianças` : 'Esta empresa ainda não publicou os preços.' }, price: from?.price ?? null };
        }
      } catch { /* shown as "no price": one company's settings failing must not hide the others */ }
      return { item: { ...base, note: service === 'camps' ? 'Veja os campos abertos e os preços na empresa.' : service === 'events' ? 'Veja os próximos eventos na empresa.' : 'Não foi possível ler o preço desta empresa.' }, price: null };
    })).then((list) => { if (live) setRows(byPrice(list)); });
    return () => { live = false; };
  }, [service, companies, children, daysPerWeek, tripsPerDay]);

  const number = (value: number, set: (n: number) => void, min: number, max: number) => (
    <input type="number" inputMode="numeric" className={input} min={min} max={max} value={value}
      onChange={(e) => set(Math.max(min, Math.min(max, Math.round(Number(e.target.value)) || min)))} />
  );

  return (
    <div className="min-h-screen bg-gray-50 font-[Fredoka]">
      <div className="max-w-2xl mx-auto px-4 py-6 space-y-5">
        {/* The platform's own header: this page belongs to no company. */}
        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2 text-lg font-extrabold tracking-tight text-gray-900">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-pink-600 text-white" aria-hidden>K</span>
            KidClub
          </span>
          <Link to="/client" className="text-sm font-medium text-blue-600 hover:underline">A minha área em {here.shortName}</Link>
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-800">{service ? FEATURES[service].label : 'De que é que precisa?'}</h1>
          <p className="text-sm text-gray-600 mt-1">
            {service ? 'Todas as empresas que têm este serviço, cada uma com o seu preço.' : 'Diga o que procura e compare todas as empresas que o fazem.'}
          </p>
        </div>

        {loadError && <p className="text-sm text-red-700 bg-red-50 rounded-lg px-3 py-2" role="alert">Não foi possível carregar as empresas. Tente outra vez.</p>}
        {!companies && !loadError && <p className="text-sm text-gray-500">A carregar…</p>}

        {companies && !service && (
          offered.length === 0
            ? <p className={`${card} text-sm text-gray-600`}>Ainda não há serviços disponíveis.</p>
            : (
              <div className="grid gap-3 sm:grid-cols-2">
                {offered.map((s) => (
                  <button key={s} type="button" onClick={() => setService(s)} className={`${card} text-left hover:border-pink-400 transition-colors flex items-center gap-4`}>
                    <span className="text-3xl" aria-hidden>{SERVICE_ICON[s]}</span>
                    <span className="min-w-0">
                      <span className="block font-semibold text-gray-800">{FEATURES[s].label}</span>
                      <span className="block text-xs text-gray-500">
                        {companies.filter((c) => hasFeature(c.features, s)).length === 1 ? '1 empresa' : `${companies.filter((c) => hasFeature(c.features, s)).length} empresas`}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            )
        )}

        {service && (
          <>
            <button type="button" onClick={() => { setService(null); setRows(null); }} className="text-sm font-medium text-blue-600 hover:underline">← Outro serviço</button>

            {(service === 'transport' || service === 'study_room') && (
              <div className={`${card} grid gap-4 sm:grid-cols-3`}>
                <label className="text-sm text-gray-700">Crianças{number(children, setChildren, 1, 6)}</label>
                <label className="text-sm text-gray-700">Dias por semana{number(daysPerWeek, setDaysPerWeek, 1, 5)}</label>
                {service === 'transport' && (
                  <label className="text-sm text-gray-700">Viagens por dia
                    <select className={input} value={tripsPerDay} onChange={(e) => setTripsPerDay(Number(e.target.value) === 1 ? 1 : 2)}>
                      <option value={2}>Ida e volta</option>
                      <option value={1}>Só uma (ida ou volta)</option>
                    </select>
                  </label>
                )}
              </div>
            )}

            {!rows && <p className="text-sm text-gray-500">A calcular preços…</p>}
            {rows?.length === 0 && <p className={`${card} text-sm text-gray-600`}>Nenhuma empresa tem este serviço de momento.</p>}
            <div className="space-y-3">
              {rows?.map(({ item, price }) => {
                const { brand } = item.company;
                return (
                  <div key={brand.id} className={card}>
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <p className="font-semibold text-gray-800 flex flex-wrap items-center gap-2">
                          {brand.name}
                          {brand.demo && <span className="text-xs font-medium bg-amber-100 text-amber-900 rounded-full px-2 py-0.5">Teste</span>}
                        </p>
                        {brand.city && <p className="text-sm text-gray-500">{brand.city}</p>}
                        {brand.description && <p className="text-sm text-gray-600 mt-1">{brand.description}</p>}
                        <p className="text-xs text-gray-500 mt-1">{item.note}</p>
                      </div>
                      <div className="sm:text-right shrink-0">
                        {price == null
                          ? <p className="text-base font-semibold text-gray-600">Preço na empresa</p>
                          : item.unit.startsWith('+')
                            ? <p><span className="text-sm text-gray-500">desde </span><span className="text-2xl font-bold text-gray-900">{eur(price)}</span><span className="text-sm text-gray-500"> + IVA</span></p>
                            : <p><span className="text-2xl font-bold text-gray-900">{eur(price)}</span><span className="text-sm text-gray-500"> {item.unit}</span></p>}
                        {item.oneOff > 0 && <p className="text-xs text-gray-500">+ {eur(item.oneOff)} uma vez (inscrição e seguro)</p>}
                      </div>
                    </div>
                    <div className="mt-4 flex justify-end">
                      <a href={tenantHrefFromHere(brand.id, CONTINUE_PATH[service])} className="inline-flex items-center justify-center min-h-[44px] bg-pink-600 text-white text-sm font-semibold px-4 py-2 rounded-xl hover:bg-pink-700">
                        Continuar em {brand.shortName}
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
            {rows && rows.length > 0 && (
              <p className="text-xs text-gray-500">
                A ordem é igual para todas as empresas: primeiro as que têm preço, da mais barata para a mais cara.
                {(service === 'transport' || service === 'study_room') && ' Preços com IVA, antes de descontos (irmãos, várias viagens); cada empresa confirma a inscrição e o valor.'}
                {' '}Ao continuar numa empresa, pode usar os dados que já deu a outra.
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
