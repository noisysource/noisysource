import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { ARCOIRIS_BRAND, brandFrom, DEFAULT_TENANT, isPlatformPath, type TenantBrand } from '@shared/lib/tenant';
import { featureState, hasFeature, type FeatureId, type FeatureState } from '@shared/lib/features';
import { db } from '../lib/firebase';
import { IS_DEFAULT_TENANT, TENANT_ID, tenantHref } from '../lib/tenant';

// The current company's name and contacts, for every page that used to say
// "Arco-Íris da Pequenada". Arco-Íris's are built in (no read, nothing changes
// for it); any other company's come from `tenants/{id}`, read once. The app
// doesn't render until they are there, so a page never shows one company's
// name over another's data.
const BrandContext = createContext<TenantBrand>(ARCOIRIS_BRAND);

export const useBrand = () => useContext(BrandContext);

// The current company's features (packages/shared/lib/features.ts): what the
// platform allows it and what it switched on. Read from the same
// `tenants/{id}` document. Arco-Íris has every feature unless its document
// says otherwise, so its pages show at once with everything on and only
// change if that document, read in the background, takes something away; a
// failed read takes nothing away.
const EVERYTHING = featureState(undefined, true);
interface Features { state: FeatureState; reload: () => void }
const FeaturesContext = createContext<Features>({ state: EVERYTHING, reload: () => undefined });

export const useFeatures = () => useContext(FeaturesContext);
/** Whether the current company has a feature on. */
export const useFeature = (feature: FeatureId) => hasFeature(useContext(FeaturesContext).state, feature);

type State = { status: 'ready'; brand: TenantBrand; features: FeatureState } | { status: 'loading' } | { status: 'missing' } | { status: 'error' };

export function TenantProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>(IS_DEFAULT_TENANT ? { status: 'ready', brand: ARCOIRIS_BRAND, features: EVERYTHING } : { status: 'loading' });
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let live = true;
    getDoc(doc(db, 'tenants', TENANT_ID)).then(
      (snap) => {
        if (!live) return;
        const data = snap.exists() ? snap.data() : undefined;
        if (IS_DEFAULT_TENANT) {
          setState({ status: 'ready', brand: ARCOIRIS_BRAND, features: featureState(data, true) });
          return;
        }
        const brand = data ? brandFrom(TENANT_ID, data) : null;
        setState(brand?.active ? { status: 'ready', brand, features: featureState(data, false) } : { status: 'missing' });
      },
      () => { if (live && !IS_DEFAULT_TENANT) setState({ status: 'error' }); },
    );
    return () => { live = false; };
  }, [version]);

  if (state.status === 'ready') {
    return (
      <FeaturesContext.Provider value={{ state: state.features, reload }}>
      <BrandContext.Provider value={state.brand}>
        {children}
      </BrandContext.Provider>
      </FeaturesContext.Provider>
    );
  }
  // The platform's own pages don't depend on the company the tab was on: if
  // that one can't be opened, they still show.
  if (state.status !== 'loading' && isPlatformPath(window.location.pathname)) return <>{children}</>;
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

/**
 * The amber bar on a test company's pages. Rendered inside the router (App):
 * it is the company's, so the platform's own pages don't show it.
 */
export function TenantBanner({ pathname }: { pathname: string }) {
  const brand = useBrand();
  if (!brand.demo || isPlatformPath(pathname)) return null;
  return (
    <div className="bg-amber-100 text-amber-900 text-xs text-center px-3 py-1.5">
      Empresa de teste: {brand.name}. Nada aqui é real.{' '}
      <a className="underline font-medium" href={tenantHref(DEFAULT_TENANT)}>Voltar ao {ARCOIRIS_BRAND.shortName}</a>
    </div>
  );
}
