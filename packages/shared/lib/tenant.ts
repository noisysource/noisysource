// KidClub serves several companies ("tenants"). Each one's data lives under
// `_apps/{tenantId}/...` in Firestore and Storage; Arco-Íris da Pequenada, the
// first one, is `_apps/arcoiris`. The companies other than Arco-Íris are listed
// in `tenants/{tenantId}` (public: name, contacts), created by the owner.
//
// This file is the part the app and anything else in the browser share: which
// company a page is for, what it is called, and who its staff are. The
// functions have their own (functions/src/kidclub/tenant.ts): the id rule and
// the staff rule are the same there, and in firestore.rules (isTenantAdmin).

export const DEFAULT_TENANT = 'arcoiris';

/** A company id is a slug: it becomes a Firestore path segment and a Storage folder. */
export const isTenantId = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9][a-z0-9-]{1,39}$/.test(v);

/** A company id from a name: "Rota Júnior, Lda." → "rota-junior-lda". */
export const tenantIdFromName = (name: string): string =>
  name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');

/** What a company is called and how to reach it: everything the pages used to say about Arco-Íris. */
export interface TenantBrand {
  id: string;
  /** "Arco-Íris da Pequenada" */
  name: string;
  /** "Arco-Íris": where the full name doesn't fit, or in a sentence. */
  shortName: string;
  /** One or two lines on what the company does, for the page that compares companies. */
  description: string;
  /** The legal entity behind the brand, for the terms and the privacy policy. */
  legalName: string;
  nif: string;
  email: string;
  address: string;
  city: string;
  logoUrl: string;
  /** A mock company, made to test with. */
  demo: boolean;
  active: boolean;
}

export const ARCOIRIS_BRAND: TenantBrand = {
  id: DEFAULT_TENANT,
  name: 'Arco-Íris da Pequenada',
  shortName: 'Arco-Íris',
  description: 'Sala de estudo, transporte escolar, festas de aniversário e campos de férias.',
  legalName: 'Noisy Phocus, Lda.',
  nif: '518942120',
  email: 'geral.arcoirisdapequenada@gmail.com',
  address: 'Avenida da Guarda Inglesa, Lote E',
  city: 'Coimbra',
  logoUrl: '/logo.png',
  demo: false,
  active: true,
};

const text = (v: unknown, max = 200): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** A `tenants/{id}` document as a brand. A missing field is empty, never Arco-Íris's. */
export function brandFrom(id: string, data: Record<string, unknown> | undefined | null): TenantBrand {
  if (id === DEFAULT_TENANT) return ARCOIRIS_BRAND;
  const name = text(data?.name, 80) || id;
  return {
    id,
    name,
    shortName: text(data?.shortName, 40) || name,
    description: text(data?.description, 300),
    legalName: text(data?.legalName, 120) || name,
    nif: text(data?.nif, 20),
    email: text(data?.email),
    address: text(data?.address),
    city: text(data?.city, 80),
    logoUrl: text(data?.logoUrl, 500),
    demo: data?.demo === true,
    active: data?.active !== false,
  };
}

/** The address parameter that names the company: `?empresa=<id>`. */
export const TENANT_PARAM = 'empresa';

/**
 * The company a page is for: the address's `?empresa=`, else the one this tab
 * was already on, else Arco-Íris. `?empresa=arcoiris` goes back to Arco-Íris.
 * Something that isn't an id counts as absent.
 */
export function tenantIdFrom(search: string, remembered: string | null | undefined): string {
  const fromUrl = new URLSearchParams(search).get(TENANT_PARAM);
  if (isTenantId(fromUrl)) return fromUrl;
  return isTenantId(remembered) ? remembered : DEFAULT_TENANT;
}

/**
 * Staff of a company, from a `users/{uid}` record. The platform's owner is
 * staff everywhere. For Arco-Íris it is `roles.rainbowAdmin`, as it always
 * was; for any other company, `tenants[<id>] == 'admin'`.
 */
export function isTenantStaff(
  user: { roles?: Record<string, unknown> | null; tenants?: Record<string, unknown> | null } | null | undefined,
  tenantId: string,
): boolean {
  if (!user) return false;
  if (user.roles?.owner === true) return true;
  return tenantId === DEFAULT_TENANT ? user.roles?.rainbowAdmin === true : user.tenants?.[tenantId] === 'admin';
}

/**
 * The pages that are the platform's own, not a company's: comparing the
 * companies, and the owner's list of them. They look the same whatever
 * company the tab was last on, and say nothing about being "in" one.
 */
export const PLATFORM_PATHS = ['/explorar', '/plataforma'];
export const isPlatformPath = (pathname: string): boolean =>
  PLATFORM_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
