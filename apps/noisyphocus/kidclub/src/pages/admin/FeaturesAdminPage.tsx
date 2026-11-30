import { useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { FEATURES, FEATURE_IDS, hasFeature, withToggled, type FeatureId } from '@shared/lib/features';
import { db } from '../../lib/firebase';
import { TENANT_ID } from '../../lib/tenant';
import { useBrand, useFeatures } from '../../contexts/TenantContext';

// /admin/funcionalidades: the company's own staff switch its features on and
// off, within what the platform gave it (`allowed`, set on /plataforma). What
// is switched off disappears from the menus, for staff and for families, and
// families can't sign up for it; what families already have stays.
export default function FeaturesAdminPage() {
  const brand = useBrand();
  const { state, reload } = useFeatures();
  const [busy, setBusy] = useState<FeatureId | null>(null);
  const [error, setError] = useState('');

  async function toggle(feature: FeatureId, on: boolean) {
    setBusy(feature);
    setError('');
    const enabled = withToggled(state, feature, on);
    const ref = doc(db, 'tenants', TENANT_ID);
    try {
      try {
        await updateDoc(ref, { enabled, updatedAt: serverTimestamp() });
      } catch (e) {
        // No document yet (Arco-Íris before anyone changed a feature): only the platform's owner can create it.
        if ((e as { code?: string })?.code !== 'not-found') throw e;
        await setDoc(ref, { enabled, updatedAt: serverTimestamp() }, { merge: true });
      }
      reload();
    } catch (e) {
      setError((e as { code?: string })?.code === 'permission-denied'
        ? 'Sem permissão para alterar. Se é a primeira alteração desta empresa, tem de ser feita pelo dono da plataforma.'
        : 'Não foi possível guardar. Tente outra vez.');
    } finally {
      setBusy(null);
    }
  }

  const groups: { title: string; kind: 'service' | 'backoffice' }[] = [
    { title: 'Serviços para as famílias', kind: 'service' },
    { title: 'Administração', kind: 'backoffice' },
  ];

  return (
    <div className="p-6 max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-800">Funcionalidades</h1>
        <p className="text-sm text-gray-500">
          O que {brand.name} tem ligado. Desligar um serviço esconde-o dos menus e impede novas inscrições; o que as famílias já têm mantém-se.
        </p>
      </div>
      {error && <p className="text-sm text-red-700 bg-red-50 rounded-lg px-3 py-2" role="alert">{error}</p>}
      {groups.map((g) => (
        <section key={g.kind}>
          <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">{g.title}</h2>
          <div className="space-y-2">
            {FEATURE_IDS.filter((f) => FEATURES[f].kind === g.kind).map((f) => {
              const allowed = state.allowed.includes(f);
              const on = hasFeature(state, f);
              return (
                <label key={f} className={`flex items-center gap-4 bg-white border border-gray-200 rounded-xl p-4 ${allowed ? 'cursor-pointer' : 'opacity-70'}`}>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-gray-800">{FEATURES[f].label}</p>
                    <p className="text-sm text-gray-600">{FEATURES[f].description}</p>
                    {!allowed && (
                      <p className="text-sm text-amber-700 mt-1">
                        {FEATURES[f].ownAccounts
                          ? 'Precisa de contas próprias da empresa (pagamentos, faturação ou email). Fale com a KidClub.'
                          : 'Não incluído no plano desta empresa. Fale com a KidClub.'}
                      </p>
                    )}
                  </div>
                  <input
                    type="checkbox"
                    className="h-6 w-6 accent-pink-600 shrink-0"
                    checked={on}
                    disabled={!allowed || busy !== null}
                    aria-label={FEATURES[f].label}
                    onChange={(e) => toggle(f, e.target.checked)}
                  />
                </label>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
