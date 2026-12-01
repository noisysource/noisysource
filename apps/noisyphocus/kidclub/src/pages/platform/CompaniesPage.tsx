import { useCallback, useEffect, useState } from 'react';
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { httpsCallable, getFunctions } from 'firebase/functions';
import { getApp } from 'firebase/app';
import { Link } from 'react-router-dom';
import { ARCOIRIS_BRAND, brandFrom, DEFAULT_TENANT, isTenantId, tenantIdFromName, type TenantBrand } from '@shared/lib/tenant';
import {
  FEATURES, FEATURE_IDS, FEATURES_WITHOUT_OWN_ACCOUNTS, PLANS, PLAN_IDS, featureState, planFeatures, withAllowed,
  type FeatureId, type FeatureState,
} from '@shared/lib/features';
import { db } from '../../lib/firebase';
import { TENANT_ID, tenantHref } from '../../lib/tenant';
import { SAMPLE_COMPANIES, SAMPLE_CONFIG, sampleConfig } from './sampleCompanies';

// The platform owner's page (/plataforma, roles.owner): the companies KidClub
// serves. Arco-Íris is always there and has no document; any other company is
// a `tenants/{id}` document, and its data starts empty under `_apps/{id}`.
// Creating one copies Arco-Íris's settings (prices, feature flags, school
// calendar) as a starting point, so its pages work at once. Nothing here
// touches a family, a subscription or a bill of any company.
//
// A new company can't invoice, take payments or send email: those accounts
// are Arco-Íris's, and the functions refuse them for anyone else
// (functions/src/externalGuard.ts).

/** The settings documents a new company starts with, copied from Arco-Íris. */
const STARTING_CONFIG = ['featureFlags', 'studyCenter', 'transportation', 'discounts', 'party', 'schoolCalendar'];

const input = 'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm';
const button = 'text-sm font-medium px-3 py-2 rounded-lg border';

const messageOf = (e: unknown) => {
  const code = (e as { code?: string })?.code ?? '';
  if (code === 'permission-denied') return 'Sem permissão: só o dono da plataforma pode fazer isto.';
  return (e as Error)?.message || 'Algo correu mal.';
};

export default function CompaniesPage() {
  const [companies, setCompanies] = useState<TenantBrand[] | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [city, setCity] = useState('Coimbra');
  const [adminEmail, setAdminEmail] = useState<Record<string, string>>({});
  const [features, setFeatures] = useState<Record<string, FeatureState>>({});

  const load = useCallback(async () => {
    const snap = await getDocs(collection(db, 'tenants'));
    const next: Record<string, FeatureState> = { [DEFAULT_TENANT]: featureState(undefined, true) };
    for (const d of snap.docs) next[d.id] = featureState(d.data(), d.id === DEFAULT_TENANT);
    setFeatures(next);
    setCompanies(snap.docs.filter((d) => d.id !== DEFAULT_TENANT && isTenantId(d.id)).map((d) => brandFrom(d.id, d.data())).sort((a, b) => a.name.localeCompare(b.name, 'pt')));
  }, []);
  useEffect(() => { load().catch((e) => setError(messageOf(e))); }, [load]);

  const run = async (fn: () => Promise<string | void>) => {
    setBusy(true); setError(''); setNotice('');
    try { const done = await fn(); if (done) setNotice(done); await load(); } catch (e) { setError(messageOf(e)); } finally { setBusy(false); }
  };

  const id = tenantIdFromName(name);
  const idTaken = id === DEFAULT_TENANT || (companies ?? []).some((c) => c.id === id);

  const create = () => run(async () => {
    if (!isTenantId(id)) throw new Error('Escreva o nome da empresa (pelo menos duas letras).');
    if (idTaken || (await getDoc(doc(db, 'tenants', id))).exists()) throw new Error(`Já existe uma empresa com o endereço “${id}”.`);
    // The company first: the rules allow nothing under `_apps/<id>` until it exists.
    await setDoc(doc(db, 'tenants', id), {
      name: name.trim(), email: email.trim(), city: city.trim(), demo: true, active: true, createdAt: serverTimestamp(),
      // Everything a company can have without provider accounts of its own, all switched on.
      allowed: FEATURES_WITHOUT_OWN_ACCOUNTS, enabled: FEATURES_WITHOUT_OWN_ACCOUNTS,
    });
    let copied = 0;
    for (const configId of STARTING_CONFIG) {
      const snap = await getDoc(doc(db, '_apps', DEFAULT_TENANT, 'config', configId));
      if (!snap.exists()) continue;
      await setDoc(doc(db, '_apps', id, 'config', configId), snap.data());
      copied++;
    }
    setName(''); setEmail('');
    return `Empresa “${name.trim()}” criada, com ${copied} definições copiadas do ${ARCOIRIS_BRAND.shortName}.`;
  });

  /** The invented companies of sampleCompanies.ts that don't exist yet. Never touches one that does. */
  const createSamples = () => run(async () => {
    const base: Record<string, Record<string, unknown> | undefined> = {};
    for (const { id: configId } of SAMPLE_CONFIG) {
      const snap = await getDoc(doc(db, '_apps', DEFAULT_TENANT, 'config', configId));
      base[configId] = snap.exists() ? snap.data() : undefined;
    }
    let created = 0;
    for (const sample of SAMPLE_COMPANIES) {
      if ((await getDoc(doc(db, 'tenants', sample.id))).exists()) continue;
      // The company first: the rules allow nothing under `_apps/<id>` until it exists.
      await setDoc(doc(db, 'tenants', sample.id), {
        name: sample.name, email: sample.email, city: sample.city, description: sample.description,
        demo: true, sample: true, active: true, createdAt: serverTimestamp(),
        allowed: sample.allowed, enabled: sample.enabled ?? sample.allowed,
      });
      for (const { id: configId } of SAMPLE_CONFIG) {
        const data = sampleConfig(sample, configId, base[configId]);
        if (data) await setDoc(doc(db, '_apps', sample.id, 'config', configId), data);
      }
      created++;
    }
    return created ? `${created} empresas de exemplo criadas.` : 'As empresas de exemplo já existem todas.';
  });

  /** Removes a test company: its settings, then the company. What families created in it stays in the database, out of reach. */
  const remove = (c: TenantBrand) => run(async () => {
    if (!c.demo) throw new Error('Só as empresas de teste podem ser apagadas aqui.');
    for (const { id: configId } of SAMPLE_CONFIG) await deleteDoc(doc(db, '_apps', c.id, 'config', configId));
    await deleteDoc(doc(db, 'tenants', c.id));
    return `${c.name} apagada.`;
  });

  const setActive = (c: TenantBrand, active: boolean) => run(async () => {
    await updateDoc(doc(db, 'tenants', c.id), { active });
    return active ? `${c.name} reativada.` : `${c.name} desligada: ninguém a consegue abrir.`;
  });

  /** What the platform allows a company. Taking a feature away also switches it off. */
  const saveAllowed = (c: TenantBrand, allowed: FeatureId[]) => run(async () => {
    const state = features[c.id] ?? featureState(undefined, c.id === DEFAULT_TENANT);
    await setDoc(doc(db, 'tenants', c.id), { ...withAllowed(state, allowed), updatedAt: serverTimestamp() }, { merge: true });
    return `Funcionalidades de ${c.name} atualizadas.`;
  });

  const addAdmin = (c: TenantBrand) => run(async () => {
    const address = (adminEmail[c.id] ?? '').trim().toLowerCase();
    if (!address) throw new Error('Escreva o email da pessoa.');
    const lookup = httpsCallable<{ email: string }, { uid: string }>(getFunctions(getApp(), 'europe-west3'), 'lookupUserByEmail');
    let uid: string;
    try { uid = (await lookup({ email: address })).data.uid; } catch { throw new Error(`${address} ainda não tem conta. Peça-lhe para entrar uma vez na aplicação e tente de novo.`); }
    const ref = doc(db, 'users', uid);
    if (!(await getDoc(ref)).exists()) throw new Error(`${address} ainda não entrou na aplicação. Peça-lhe para entrar uma vez e tente de novo.`);
    await updateDoc(ref, { [`tenants.${c.id}`]: 'admin' });
    setAdminEmail((old) => ({ ...old, [c.id]: '' }));
    return `${address} é agora administrador de ${c.name}.`;
  });

  return (
    <div className="min-h-screen bg-gray-50 font-[Fredoka]">
      <div className="max-w-3xl mx-auto px-4 py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-800">Empresas</h1>
            <p className="text-sm text-gray-500">As empresas que usam a plataforma. Cada uma tem os seus dados, separados das outras.</p>
          </div>
          <Link to="/admin" className={`${button} border-gray-300 text-gray-700 bg-white`}>Voltar à administração</Link>
        </div>

        {error && <p className="text-sm text-red-700 bg-red-50 rounded-lg px-3 py-2" role="alert">{error}</p>}
        {notice && <p className="text-sm text-green-800 bg-green-50 rounded-lg px-3 py-2">{notice}</p>}

        <section className="bg-white rounded-2xl border border-gray-200 p-5 space-y-3">
          <h2 className="font-semibold text-gray-800">Nova empresa de teste</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-sm text-gray-700 sm:col-span-1">Nome
              <input className={`${input} mt-1`} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="ex. Girassol Kids" />
            </label>
            <label className="text-sm text-gray-700">Email de contacto
              <input className={`${input} mt-1`} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="geral@exemplo.pt" />
            </label>
            <label className="text-sm text-gray-700">Localidade
              <input className={`${input} mt-1`} value={city} maxLength={80} onChange={(e) => setCity(e.target.value)} />
            </label>
          </div>
          {name.trim() && (
            <p className={`text-xs ${idTaken ? 'text-red-600' : 'text-gray-500'}`}>
              Endereço: <code>?empresa={id || '…'}</code>{idTaken && ' (já existe)'}
            </p>
          )}
          <p className="text-xs text-gray-500">
            Começa com as definições do {ARCOIRIS_BRAND.shortName} (preços, serviços ligados, calendário escolar) e sem famílias.
            Não emite faturas, não recebe pagamentos nem envia emails: essas contas são do {ARCOIRIS_BRAND.shortName}.
          </p>
          <button type="button" disabled={busy || !isTenantId(id) || idTaken} onClick={create} className={`${button} bg-pink-600 border-pink-600 text-white disabled:opacity-40`}>
            {busy ? 'A criar…' : 'Criar empresa'}
          </button>
        </section>

        <section className="bg-white rounded-2xl border border-gray-200 p-5 space-y-3">
          <h2 className="font-semibold text-gray-800">Empresas de exemplo</h2>
          <p className="text-sm text-gray-600">
            {SAMPLE_COMPANIES.length} empresas inventadas para testar: umas com todos os serviços, outras só com um, com preços diferentes,
            uma sem preço publicado e uma com um serviço desligado. Ficam marcadas como “Teste”. As que já existirem não são alteradas.
          </p>
          <p className="text-xs text-gray-500">{SAMPLE_COMPANIES.map((c) => c.name).join(' · ')}</p>
          <button type="button" disabled={busy} onClick={createSamples} className={`${button} bg-pink-600 border-pink-600 text-white disabled:opacity-40`}>
            {busy ? 'A criar…' : 'Criar empresas de exemplo'}
          </button>
        </section>

        <section className="space-y-3">
          <CompanyCard brand={ARCOIRIS_BRAND} current={TENANT_ID === DEFAULT_TENANT} note="A primeira empresa. Os administradores são os de sempre.">
            <AllowedFeatures state={features[DEFAULT_TENANT]} hasOwnAccounts busy={busy} onSave={(list) => saveAllowed(ARCOIRIS_BRAND, list)} />
          </CompanyCard>
          {companies === null && !error && <p className="text-sm text-gray-500">A carregar…</p>}
          {companies?.map((c) => (
            <CompanyCard key={c.id} brand={c} current={TENANT_ID === c.id}>
              <AllowedFeatures state={features[c.id]} hasOwnAccounts={false} busy={busy} onSave={(list) => saveAllowed(c, list)} />
              <div className="flex flex-wrap gap-2 items-end pt-3 border-t border-gray-100">
                <label className="text-sm text-gray-700 flex-1 min-w-[200px]">Tornar administrador (email)
                  <input className={`${input} mt-1`} type="email" value={adminEmail[c.id] ?? ''} onChange={(e) => setAdminEmail((old) => ({ ...old, [c.id]: e.target.value }))} placeholder="pessoa@exemplo.pt" />
                </label>
                <button type="button" disabled={busy} onClick={() => addAdmin(c)} className={`${button} border-gray-300 text-gray-700 bg-white`}>Adicionar</button>
                <button type="button" disabled={busy} onClick={() => setActive(c, !c.active)} className={`${button} ${c.active ? 'border-red-200 text-red-700' : 'border-green-300 text-green-800'} bg-white`}>
                  {c.active ? 'Desligar' : 'Reativar'}
                </button>
                {c.demo && (
                  <button type="button" disabled={busy} onClick={() => { if (window.confirm(`Apagar ${c.name}? As inscrições e famílias criadas nela deixam de estar acessíveis.`)) remove(c); }} className={`${button} border-red-200 text-red-700 bg-white`}>
                    Apagar
                  </button>
                )}
              </div>
            </CompanyCard>
          ))}
        </section>
      </div>
    </div>
  );
}

function CompanyCard({ brand, current, note, children }: { brand: TenantBrand; current: boolean; note?: string; children?: React.ReactNode }) {
  return (
    <div className="bg-white rounded-2xl border border-gray-200 p-5 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-gray-800 flex flex-wrap items-center gap-2">
            {brand.name}
            {brand.demo && <span className="text-xs font-medium bg-amber-100 text-amber-900 rounded-full px-2 py-0.5">Teste</span>}
            {!brand.active && <span className="text-xs font-medium bg-gray-200 text-gray-700 rounded-full px-2 py-0.5">Desligada</span>}
            {current && <span className="text-xs font-medium bg-blue-100 text-blue-800 rounded-full px-2 py-0.5">Aberta neste separador</span>}
          </p>
          <p className="text-sm text-gray-500 break-all">{[brand.city, brand.email, `?empresa=${brand.id}`].filter(Boolean).join(' · ')}</p>
          {brand.description && <p className="text-sm text-gray-600 mt-1">{brand.description}</p>}
          {note && <p className="text-xs text-gray-500 mt-1">{note}</p>}
        </div>
        {brand.active && (
          <div className="flex gap-2">
            <a href={tenantHref(brand.id)} className={`${button} border-gray-300 text-gray-700 bg-white`}>Abrir</a>
            <a href={tenantHref(brand.id, '/admin')} className={`${button} border-purple-200 text-purple-700 bg-purple-50`}>Administração</a>
          </div>
        )}
      </div>
      {children}
    </div>
  );
}

/** The features the platform allows one company: tick, or start from a plan, then save. */
function AllowedFeatures({ state, hasOwnAccounts, busy, onSave }: {
  state: FeatureState | undefined; hasOwnAccounts: boolean; busy: boolean; onSave: (allowed: FeatureId[]) => void;
}) {
  const [draft, setDraft] = useState<FeatureId[] | null>(null);
  if (!state) return null;
  const allowed = draft ?? state.allowed;
  const dirty = draft !== null && (draft.length !== state.allowed.length || draft.some((f) => !state.allowed.includes(f)));
  const toggle = (f: FeatureId, on: boolean) => setDraft(FEATURE_IDS.filter((x) => (x === f ? on : allowed.includes(x))));
  return (
    <details className="pt-3 border-t border-gray-100" open={dirty}>
      <summary className="text-sm font-medium text-gray-700 cursor-pointer">
        Funcionalidades permitidas ({state.allowed.length} de {FEATURE_IDS.length}; {state.on.length} ligadas pela empresa)
      </summary>
      <div className="mt-3 space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-gray-500">Começar por um plano:</span>
          {PLAN_IDS.map((p) => (
            <button key={p} type="button" onClick={() => setDraft(planFeatures(p, hasOwnAccounts))} className="px-2.5 py-1 rounded-full border border-gray-300 bg-white text-gray-700 hover:bg-gray-50">
              {PLANS[p].label}
            </button>
          ))}
        </div>
        <div className="grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
          {FEATURE_IDS.map((f) => {
            const blocked = FEATURES[f].ownAccounts && !hasOwnAccounts;
            return (
              <label key={f} className={`flex items-start gap-2 text-sm ${blocked ? 'text-gray-400' : 'text-gray-800'}`}>
                <input type="checkbox" className="mt-0.5 h-4 w-4 accent-pink-600" checked={allowed.includes(f)} disabled={blocked || busy} onChange={(e) => toggle(f, e.target.checked)} />
                <span>{FEATURES[f].label}{blocked && <span className="block text-xs">precisa de contas próprias da empresa</span>}</span>
              </label>
            );
          })}
        </div>
        <div className="flex gap-2">
          <button type="button" disabled={!dirty || busy} onClick={() => { onSave(allowed); setDraft(null); }} className={`${button} bg-pink-600 border-pink-600 text-white disabled:opacity-40`}>Guardar</button>
          {dirty && <button type="button" onClick={() => setDraft(null)} className={`${button} border-gray-300 text-gray-700 bg-white`}>Desfazer</button>}
        </div>
      </div>
    </details>
  );
}
