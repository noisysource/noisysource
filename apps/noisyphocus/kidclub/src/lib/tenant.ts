import { DEFAULT_TENANT, TENANT_PARAM, tenantIdFrom } from '@shared/lib/tenant';

// The company this tab is for, decided once when the page loads and fixed
// until it reloads: every Firestore path (db.ts), Storage path and callable
// (callable.ts) reads it. `?empresa=<id>` picks a company; the tab remembers
// it (sessionStorage), so links inside the app needn't carry it. With nothing
// said it is Arco-Íris, which is what every address was before 2026-11-29.
const KEY = 'kidclub_tenant';

function resolve(): string {
  let remembered: string | null = null;
  try { remembered = window.sessionStorage.getItem(KEY); } catch { /* storage blocked: the address alone decides */ }
  const id = tenantIdFrom(window.location.search, remembered);
  try {
    if (id === DEFAULT_TENANT) window.sessionStorage.removeItem(KEY);
    else window.sessionStorage.setItem(KEY, id);
  } catch { /* fine */ }
  return id;
}

export const TENANT_ID = resolve();
export const IS_DEFAULT_TENANT = TENANT_ID === DEFAULT_TENANT;

/** The address that opens the app for a company. Opening it reloads the page, which is what switches company. */
export const tenantHref = (tenantId: string, path = '/') => `${path}?${TENANT_PARAM}=${encodeURIComponent(tenantId)}`;
