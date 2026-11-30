import { useEffect, useState } from 'react';
import type { TenantBrand } from '@shared/lib/tenant';
import { FROM_TENANT_ID } from '../../lib/tenant';
import { childKey, companyBrand, copyChildren, originChildren, originProfile, type OriginChild, type OriginProfile } from '../../lib/importFromCompany';

// Offers shown to a parent who came from another company (see
// lib/importFromCompany.ts). They show nothing when the parent didn't come
// from one, or has nothing there, or anything fails: they are a convenience,
// never in the way.

/** On the profile form: "use what I already told <company>". */
export function UseProfileFromCompany({ uid, onUse }: { uid: string | undefined; onUse: (p: OriginProfile) => void }) {
  const [found, setFound] = useState<{ brand: TenantBrand; profile: OriginProfile } | null>(null);
  const [used, setUsed] = useState(false);
  useEffect(() => {
    if (!FROM_TENANT_ID || !uid) return;
    let live = true;
    Promise.all([companyBrand(FROM_TENANT_ID), originProfile(FROM_TENANT_ID, uid)])
      .then(([brand, profile]) => { if (live && profile) setFound({ brand, profile }); })
      .catch(() => undefined);
    return () => { live = false; };
  }, [uid]);
  if (!found) return null;
  return (
    <div className="bg-blue-50 border border-blue-200 rounded-lg px-4 py-3 text-sm text-blue-900 mb-4 flex flex-wrap items-center justify-between gap-2">
      <span>{used ? `Dados de ${found.brand.name} preenchidos. Confirme e guarde.` : `Já preencheu estes dados em ${found.brand.name}.`}</span>
      {!used && (
        <button type="button" onClick={() => { onUse(found.profile); setUsed(true); }} className="font-medium underline">
          Usar os mesmos dados
        </button>
      )}
    </div>
  );
}

/** On the children page: "add the children I already have in <company>". */
export function CopyChildrenFromCompany({ uid, familyId, existing, onCopied }: {
  uid: string | undefined; familyId: string | undefined; existing: { firstName: string; lastName: string }[]; onCopied: () => void;
}) {
  const [found, setFound] = useState<{ brand: TenantBrand; children: OriginChild[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!FROM_TENANT_ID || !uid) return;
    let live = true;
    Promise.all([companyBrand(FROM_TENANT_ID), originChildren(FROM_TENANT_ID, uid)])
      .then(([brand, children]) => { if (live) setFound({ brand, children }); })
      .catch(() => undefined);
    return () => { live = false; };
  }, [uid]);
  if (!found || !familyId || !uid) return null;
  const here = new Set(existing.map(childKey));
  const missing = found.children.filter((c) => !here.has(childKey(c)));
  if (missing.length === 0) return null;
  const names = missing.map((c) => c.firstName).join(', ');
  return (
    <div className="bg-blue-50 border border-blue-200 rounded-lg px-4 py-3 text-sm text-blue-900 flex flex-wrap items-center justify-between gap-2">
      <span>
        {missing.length === 1 ? `Tem uma criança em ${found.brand.name}: ${names}.` : `Tem ${missing.length} crianças em ${found.brand.name}: ${names}.`}
        {error && <span className="block text-red-700">{error}</span>}
      </span>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true); setError('');
          try { await copyChildren(familyId, uid, missing); onCopied(); } catch { setError('Não foi possível copiar. Adicione a criança à mão.'); } finally { setBusy(false); }
        }}
        className="font-medium underline disabled:opacity-50"
      >
        {busy ? 'A copiar…' : missing.length === 1 ? 'Adicionar aqui' : 'Adicionar aqui todas'}
      </button>
    </div>
  );
}
