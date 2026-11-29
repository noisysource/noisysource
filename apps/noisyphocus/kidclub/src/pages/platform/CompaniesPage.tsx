import { useCallback, useEffect, useState } from 'react';
import { collection, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { httpsCallable, getFunctions } from 'firebase/functions';
import { getApp } from 'firebase/app';
import { Link } from 'react-router-dom';
import { ARCOIRIS_BRAND, brandFrom, DEFAULT_TENANT, isTenantId, tenantIdFromName, type TenantBrand } from '@shared/lib/tenant';
import { db } from '../../lib/firebase';
import { TENANT_ID, tenantHref } from '../../lib/tenant';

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

  const load = useCallback(async () => {
    const snap = await getDocs(collection(db, 'tenants'));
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

  const setActive = (c: TenantBrand, active: boolean) => run(async () => {
    await updateDoc(doc(db, 'tenants', c.id), { active });
    return active ? `${c.name} reativada.` : `${c.name} desligada: ninguém a consegue abrir.`;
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

        <section className="space-y-3">
          <CompanyCard brand={ARCOIRIS_BRAND} current={TENANT_ID === DEFAULT_TENANT} note="A primeira empresa. Os administradores são os de sempre." />
          {companies === null && !error && <p className="text-sm text-gray-500">A carregar…</p>}
          {companies?.map((c) => (
            <CompanyCard key={c.id} brand={c} current={TENANT_ID === c.id}>
              <div className="flex flex-wrap gap-2 items-end pt-3 border-t border-gray-100">
                <label className="text-sm text-gray-700 flex-1 min-w-[200px]">Tornar administrador (email)
                  <input className={`${input} mt-1`} type="email" value={adminEmail[c.id] ?? ''} onChange={(e) => setAdminEmail((old) => ({ ...old, [c.id]: e.target.value }))} placeholder="pessoa@exemplo.pt" />
                </label>
                <button type="button" disabled={busy} onClick={() => addAdmin(c)} className={`${button} border-gray-300 text-gray-700 bg-white`}>Adicionar</button>
                <button type="button" disabled={busy} onClick={() => setActive(c, !c.active)} className={`${button} ${c.active ? 'border-red-200 text-red-700' : 'border-green-300 text-green-800'} bg-white`}>
                  {c.active ? 'Desligar' : 'Reativar'}
                </button>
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
