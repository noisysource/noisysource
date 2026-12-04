import { describe, it, expect } from 'vitest';
import { ARCOIRIS_BRAND, brandFrom, isTenantId, isTenantStaff, tenantIdFrom, tenantIdFromName } from '@shared/lib/tenant';
import { withTenant } from './callableData';

describe('which company a page is for', () => {
  it('is Arco-Íris when nothing says otherwise, as every address was before', () => {
    expect(tenantIdFrom('', null)).toBe('arcoiris');
    expect(tenantIdFrom('?utm_source=x', undefined)).toBe('arcoiris');
  });
  it('is the one in the address, then the one the tab remembers', () => {
    expect(tenantIdFrom('?empresa=girassol', null)).toBe('girassol');
    expect(tenantIdFrom('', 'girassol')).toBe('girassol');
    expect(tenantIdFrom('?empresa=rota-junior', 'girassol')).toBe('rota-junior');
  });
  it('goes back to Arco-Íris when the address says so', () => {
    expect(tenantIdFrom('?empresa=arcoiris', 'girassol')).toBe('arcoiris');
  });
  it('ignores something that is not a company id', () => {
    expect(tenantIdFrom('?empresa=../arcoiris', null)).toBe('arcoiris');
    expect(tenantIdFrom('?empresa=A%20B', 'girassol')).toBe('girassol');
    expect(tenantIdFrom('', 'x/y')).toBe('arcoiris');
  });
  it('makes an id from a name', () => {
    expect(tenantIdFromName('Rota Júnior, Lda.')).toBe('rota-junior-lda');
    expect(tenantIdFromName('  Festa na Lua  ')).toBe('festa-na-lua');
    expect(isTenantId(tenantIdFromName('Colmeia dos Miúdos'))).toBe(true);
    expect(isTenantId(tenantIdFromName('!'))).toBe(false);
    expect(isTenantId(tenantIdFromName('x'.repeat(60) + ' y'))).toBe(true);
  });
});

describe('what a company is called', () => {
  it("Arco-Íris's name and contacts are built in, whatever a document says", () => {
    expect(brandFrom('arcoiris', { name: 'Something else' })).toBe(ARCOIRIS_BRAND);
    expect(ARCOIRIS_BRAND.name).toBe('Arco-Íris da Pequenada');
  });
  it("another company never borrows Arco-Íris's", () => {
    const b = brandFrom('girassol', { name: ' Girassol Kids ', email: 'geral@girassol.example', demo: true });
    expect(b).toMatchObject({ id: 'girassol', name: 'Girassol Kids', shortName: 'Girassol Kids', legalName: 'Girassol Kids', email: 'geral@girassol.example', nif: '', address: '', logoUrl: '', demo: true, active: true });
    expect(brandFrom('ghost', undefined)).toMatchObject({ name: 'ghost', email: '', active: true });
    expect(brandFrom('off', { active: false }).active).toBe(false);
  });
});

describe('who is staff of a company', () => {
  const rainbow = { roles: { rainbowAdmin: true } };
  const girassol = { roles: { rainbowAdmin: false }, tenants: { girassol: 'admin' } };
  const owner = { roles: { owner: true } };
  it('Arco-Íris: rainbowAdmin, as before, or the owner', () => {
    expect(isTenantStaff(rainbow, 'arcoiris')).toBe(true);
    expect(isTenantStaff(owner, 'arcoiris')).toBe(true);
    expect(isTenantStaff(girassol, 'arcoiris')).toBe(false);
    expect(isTenantStaff({ roles: {} }, 'arcoiris')).toBe(false);
    expect(isTenantStaff(null, 'arcoiris')).toBe(false);
  });
  it("another company: its own admins and the owner, never Arco-Íris's", () => {
    expect(isTenantStaff(girassol, 'girassol')).toBe(true);
    expect(isTenantStaff(owner, 'girassol')).toBe(true);
    expect(isTenantStaff(rainbow, 'girassol')).toBe(false);
    expect(isTenantStaff(girassol, 'rota-junior')).toBe(false);
    expect(isTenantStaff({ tenants: { girassol: 'parent' } }, 'girassol')).toBe(false);
  });
});

describe('what a callable sends', () => {
  it('adds the company to the data, and sends it alone when there is none', () => {
    expect(withTenant({ billingId: 'b1' }, 'girassol')).toEqual({ billingId: 'b1', tenantId: 'girassol' });
    expect(withTenant(undefined, 'girassol')).toEqual({ tenantId: 'girassol' });
    expect(withTenant(null, 'arcoiris')).toEqual({ tenantId: 'arcoiris' });
  });
  it("the page's company wins over one the caller put in the data", () => {
    expect(withTenant({ tenantId: 'arcoiris', x: 1 }, 'girassol')).toEqual({ tenantId: 'girassol', x: 1 });
  });
});
