import { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { Building2, LogIn, LogOut, PlayCircle, Settings2, Users } from 'lucide-react';
import { describeSignInError, signIn, signOutUser, watchAuth } from './lib/auth';
import { OWNER_EMAIL } from './lib/firebase';
import { firestoreStore } from './lib/firestoreStore';
import { localStore } from './lib/localStore';
import { EMPTY, type Data, type Session } from './lib/store';
import { Button, Select, messageOf } from './components/ui';
import { InstallButton } from './components/InstallButton';
import { ParentBookings, ParentHome } from './pages/Parent';
import { CompanyBackOffice, isCompanyTab, type CompanyTab } from './pages/Company';
import { PlatformAdmin, isAdminTab, type AdminTab } from './pages/Admin';

// Routes live in the hash (one static page, any host):
//   #/                      a parent asks for a service
//   #/pedidos               a parent's bookings
//   #/empresa/<id>/<tab>    a company's back office
//   #/plataforma/<tab>      the owner's side
type Route =
  | { side: 'parent'; page: 'home' | 'bookings' }
  | { side: 'company'; companyId: string; tab: CompanyTab }
  | { side: 'admin'; tab: AdminTab };

function parseRoute(hash: string): Route {
  const [a, b, c] = hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  if (a === 'pedidos') return { side: 'parent', page: 'bookings' };
  if (a === 'empresa') return { side: 'company', companyId: b ?? '', tab: isCompanyTab(c ?? '') ? (c as CompanyTab) : 'pedidos' };
  if (a === 'plataforma') return { side: 'admin', tab: isAdminTab(b ?? '') ? (b as AdminTab) : 'empresas' };
  return { side: 'parent', page: 'home' };
}
const hashOf = (r: Route): string =>
  r.side === 'parent' ? (r.page === 'bookings' ? '#/pedidos' : '#/')
    : r.side === 'company' ? `#/empresa/${encodeURIComponent(r.companyId)}/${r.tab}`
      : `#/plataforma/${r.tab}`;

const DEMO_KEY = 'kidclub-platform-demo-on';
const DEMO_SESSION: Session = { mode: 'demo', uid: 'demo-parent', email: 'maria@exemplo.pt', name: 'Maria Silva', isAdmin: true };

function Logo() {
  return (
    <span className="inline-flex items-center gap-2 text-lg font-extrabold tracking-tight text-white">
      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-400 text-teal-950">K</span>
      KidClub
    </span>
  );
}

function Welcome({ user, onDemo }: { user: User | null; onDemo: () => void }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex min-h-screen flex-col bg-teal-950">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 py-10">
        <Logo />
        <h1 className="mt-8 text-3xl font-extrabold leading-tight text-white">Tudo para os miúdos, num só sítio.</h1>
        <p className="mt-3 text-teal-100">
          Transporte escolar, sala de estudo, festas e campos de férias. Diga o que precisa e compare as empresas que o podem fazer, cada uma com o seu preço.
        </p>
        <div className="mt-8 space-y-3">
          {user && !user.emailVerified ? (
            <p className="rounded-xl bg-amber-100 p-3 text-sm text-amber-900">Confirme o email {user.email} para continuar.</p>
          ) : null}
          <Button className="w-full !bg-amber-400 !text-teal-950 hover:!bg-amber-300" onClick={() => (user ? signOutUser() : signIn()).catch((e) => setError(describeSignInError(e)))}>
            {user ? <LogOut size={18} /> : <LogIn size={18} />} {user ? 'Sair' : 'Entrar com Google'}
          </Button>
          <Button variant="secondary" className="w-full !border-teal-700 !bg-transparent !text-white hover:!bg-teal-900" onClick={onDemo}>
            <PlayCircle size={18} /> Ver demonstração
          </Button>
          {error && <p className="text-sm text-red-200" role="alert">{error}</p>}
        </div>
        <p className="mt-6 text-xs text-teal-200/80">A demonstração usa empresas inventadas e guarda tudo só neste navegador.</p>
      </div>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [demo, setDemo] = useState(() => {
    try { return window.localStorage.getItem(DEMO_KEY) === '1' || new URLSearchParams(window.location.search).has('demo'); } catch { return false; }
  });
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash));
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => watchAuth(setUser), []);
  useEffect(() => {
    const onHash = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const go = (r: Route) => { window.location.hash = hashOf(r); window.scrollTo(0, 0); };

  const session = useMemo<Session | null>(() => {
    if (demo) return DEMO_SESSION;
    if (!user || !user.emailVerified || !user.email) return null;
    return { mode: 'live', uid: user.uid, email: user.email, name: user.displayName ?? '', isAdmin: user.email === OWNER_EMAIL };
  }, [demo, user]);
  const store = demo ? localStore : firestoreStore;

  useEffect(() => {
    if (!session) return;
    setData(null);
    setError(null);
    return store.subscribe(session, setData, (e) => setError(messageOf(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.mode, session?.uid]);

  if (!demo && user === undefined) return <div className="flex min-h-screen items-center justify-center text-sm text-stone-500">A carregar…</div>;
  if (!session) {
    return <Welcome user={user ?? null} onDemo={() => { try { window.localStorage.setItem(DEMO_KEY, '1'); } catch { /* fine */ } setDemo(true); }} />;
  }

  const d = data ?? EMPTY;
  // The companies whose back office this session may open: all for the owner,
  // otherwise the ones whose account lists its address.
  const myCompanies = d.companies.filter((c) => session.isAdmin || d.accounts[c.id]);
  const company = route.side === 'company' ? myCompanies.find((c) => c.id === route.companyId) ?? myCompanies[0] : undefined;
  const leave = () => {
    if (demo) { try { window.localStorage.removeItem(DEMO_KEY); } catch { /* fine */ } setDemo(false); window.location.hash = '#/'; } else signOutUser();
  };

  const sides = [
    { id: 'parent', label: 'Pais', icon: Users, show: true, onClick: () => go({ side: 'parent', page: 'home' }) },
    { id: 'company', label: 'Empresa', icon: Building2, show: myCompanies.length > 0, onClick: () => go({ side: 'company', companyId: (company ?? myCompanies[0]).id, tab: 'pedidos' }) },
    { id: 'admin', label: 'Plataforma', icon: Settings2, show: session.isAdmin, onClick: () => go({ side: 'admin', tab: 'empresas' }) },
  ].filter((s) => s.show);

  return (
    <div className="min-h-screen pb-[env(safe-area-inset-bottom)]">
      <header className="bg-teal-950 pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <button type="button" onClick={() => go({ side: 'parent', page: 'home' })} aria-label="KidClub, início"><Logo /></button>
          {sides.length > 1 && (
            <nav className="order-3 flex w-full gap-1 rounded-xl bg-teal-900 p-1 sm:order-none sm:w-auto" aria-label="Lado da plataforma">
              {sides.map((s) => (
                <button key={s.id} type="button" onClick={s.onClick} aria-current={route.side === s.id ? 'page' : undefined}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold sm:flex-none ${route.side === s.id ? 'bg-white text-teal-950' : 'text-teal-100 hover:bg-teal-800'}`}>
                  <s.icon size={16} /> {s.label}
                </button>
              ))}
            </nav>
          )}
          <div className="ml-auto flex items-center gap-2">
            <InstallButton />
            <span className="hidden text-sm text-teal-100 sm:inline">{session.mode === 'demo' ? 'Demonstração' : session.email}</span>
            <button type="button" onClick={leave} className="rounded-lg px-3 py-2 text-sm font-semibold text-teal-100 hover:bg-teal-800">
              {demo ? 'Sair da demonstração' : 'Sair'}
            </button>
          </div>
        </div>
      </header>
      {session.mode === 'demo' && (
        <div className="bg-amber-100 px-4 py-2 text-center text-xs text-amber-900">
          Demonstração com empresas inventadas. Pode ver os três lados: pais, empresa e plataforma. Nada sai deste navegador.
        </div>
      )}

      <main className="mx-auto max-w-4xl px-4 py-6">
        {error && <p className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-800" role="alert">{error}</p>}
        {!data ? (
          <p className="py-16 text-center text-sm text-stone-500">A carregar…</p>
        ) : route.side === 'admin' && session.isAdmin ? (
          <PlatformAdmin data={d} session={session} store={store} tab={route.tab} onTab={(tab) => go({ side: 'admin', tab })} onOpenCompany={(companyId) => go({ side: 'company', companyId, tab: 'pedidos' })} />
        ) : route.side === 'company' && company ? (
          <>
            {myCompanies.length > 1 && (
              <div className="mb-4 max-w-xs">
                <Select aria-label="Empresa" value={company.id} onChange={(e) => go({ side: 'company', companyId: e.target.value, tab: route.tab })}>
                  {myCompanies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              </div>
            )}
            <CompanyBackOffice key={company.id} company={company} account={d.accounts[company.id]} data={d} store={store} tab={route.tab} onTab={(tab) => go({ side: 'company', companyId: company.id, tab })} />
          </>
        ) : route.side === 'parent' && route.page === 'bookings' ? (
          <ParentBookings data={d} session={session} store={store} onNew={() => go({ side: 'parent', page: 'home' })} />
        ) : (
          <>
            <ParentHome data={d} session={session} store={store} onBooked={() => go({ side: 'parent', page: 'bookings' })} />
            {d.bookings.some((b) => b.parentUid === session.uid) && (
              <p className="mt-8 text-center"><Button variant="ghost" onClick={() => go({ side: 'parent', page: 'bookings' })}>Ver os meus pedidos</Button></p>
            )}
          </>
        )}
      </main>
    </div>
  );
}
