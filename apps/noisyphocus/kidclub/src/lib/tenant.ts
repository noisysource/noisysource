import { DEFAULT_TENANT, TENANT_PARAM, isTenantId, tenantIdFrom } from '@shared/lib/tenant';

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

// Coming from another company (the "compare companies" page sends `&de=<id>`):
// remembered for the tab, so this company can offer to reuse what the parent
// already told the other one. Reading it is the parent reading their own
// records there; nothing of anyone else's.
const FROM_KEY = 'kidclub_from_tenant';
export const FROM_PARAM = 'de';

function resolveFrom(): string | null {
  let id: string | null = null;
  try {
    const fromUrl = new URLSearchParams(window.location.search).get(FROM_PARAM);
    if (isTenantId(fromUrl)) window.sessionStorage.setItem(FROM_KEY, fromUrl);
    id = window.sessionStorage.getItem(FROM_KEY);
  } catch { /* storage blocked: no offer */ }
  return isTenantId(id) && id !== TENANT_ID ? id : null;
}

/** The company the parent came from, when it isn't this one. */
export const FROM_TENANT_ID = resolveFrom();

/** The address that takes a parent from this company into another, saying where they came from. */
export const tenantHrefFromHere = (tenantId: string, path = '/') =>
  tenantId === TENANT_ID ? path : `${tenantHref(tenantId, path)}&${FROM_PARAM}=${encodeURIComponent(TENANT_ID)}`;
