import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { FEATURES, type FeatureId } from '@shared/lib/features';
import { useBrand, useFeature } from '../contexts/TenantContext';

/**
 * A page that belongs to a feature: shown only when the current company has
 * it on. Menus hide the links too; this is for an address typed or bookmarked.
 * It only decides what the app shows: the functions and the Firestore rules
 * refuse the work itself.
 */
export function FeatureRoute({ feature, children }: { feature: FeatureId; children: ReactNode }) {
  const on = useFeature(feature);
  const brand = useBrand();
  if (on) return <>{children}</>;
  return (
    <div className="p-8 text-center space-y-3">
      <h1 className="text-lg font-semibold text-gray-800">{FEATURES[feature].label}</h1>
      <p className="text-sm text-gray-600">{brand.name} não tem este serviço disponível de momento.</p>
      <Link to="/" className="inline-block text-sm font-medium text-blue-600 underline">Voltar ao início</Link>
    </div>
  );
}
