import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { ARCOIRIS_BRAND, brandFrom, DEFAULT_TENANT, type TenantBrand } from '@shared/lib/tenant';
import { db } from '../lib/firebase';
import { IS_DEFAULT_TENANT, TENANT_ID, tenantHref } from '../lib/tenant';

// The current company's name and contacts, for every page that used to say
// "Arco-Íris da Pequenada". Arco-Íris's are built in (no read, nothing changes
// for it); any other company's come from `tenants/{id}`, read once. The app
// doesn't render until they are there, so a page never shows one company's
// name over another's data.
const BrandContext = createContext<TenantBrand>(ARCOIRIS_BRAND);

export const useBrand = () => useContext(BrandContext);

type State = { status: 'ready'; brand: TenantBrand } | { status: 'loading' } | { status: 'missing' } | { status: 'error' };

export function TenantProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>(IS_DEFAULT_TENANT ? { status: 'ready', brand: ARCOIRIS_BRAND } : { status: 'loading' });

  useEffect(() => {
    if (IS_DEFAULT_TENANT) return;
    let live = true;
    getDoc(doc(db, 'tenants', TENANT_ID)).then(
      (snap) => {
        if (!live) return;
        const brand = snap.exists() ? brandFrom(TENANT_ID, snap.data()) : null;
        setState(brand?.active ? { status: 'ready', brand } : { status: 'missing' });
      },
      () => { if (live) setState({ status: 'error' }); },
    );
    return () => { live = false; };
  }, []);

  if (state.status === 'ready') {
    return (
      <BrandContext.Provider value={state.brand}>
        {state.brand.demo && (
          <div className="bg-amber-100 text-amber-900 text-xs text-center px-3 py-1.5">
            Empresa de teste: {state.brand.name}. Nada aqui é real.{' '}
            <a className="underline font-medium" href={tenantHref(DEFAULT_TENANT)}>Voltar ao {ARCOIRIS_BRAND.shortName}</a>
          </div>
        )}
        {children}
      </BrandContext.Provider>
    );
  }
  if (state.status === 'loading') {
    return <div className="min-h-screen flex items-center justify-center"><div className="w-6 h-6 border-2 border-pink-500 border-t-transparent rounded-full animate-spin" /></div>;
  }
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
      <div className="bg-white rounded-2xl shadow p-8 max-w-sm text-center space-y-3">
        <h1 className="text-xl font-bold text-gray-800">
          {state.status === 'missing' ? 'Empresa não encontrada' : 'Não foi possível abrir esta empresa'}
        </h1>
        <p className="text-sm text-gray-600">
          {state.status === 'missing'
            ? `Não existe nenhuma empresa ativa com o endereço “${TENANT_ID}”.`
            : 'Verifique a ligação à internet e tente outra vez.'}
        </p>
        <a className="inline-block text-sm font-medium text-blue-600 underline" href={tenantHref(DEFAULT_TENANT)}>Ir para {ARCOIRIS_BRAND.name}</a>
      </div>
    </div>
  );
}
