import * as admin from "firebase-admin";
import { HttpsError } from "firebase-functions/v2/https";
import { DEFAULT_TENANT, TENANTS, currentTenant } from "./tenant";
import { FEATURES, featureState, hasFeature, type FeatureId, type FeatureState } from "./features";

// The current company's features, for functions that must refuse work a
// company hasn't got (see features.ts for what a feature is). Read from
// `tenants/{tenantId}`, kept for a minute per instance.
//
// Arco-Íris has every feature unless its document says otherwise, and a
// failure to read that document never takes a feature away from it: this code
// arrived after Arco-Íris's families, and must not be what stops them.

const TTL_MS = 60_000;
const cache = new Map<string, { state: FeatureState; at: number }>();

export async function tenantFeatures(): Promise<FeatureState> {
  const tenantId = currentTenant();
  const isDefault = tenantId === DEFAULT_TENANT;
  const hit = cache.get(tenantId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.state;
  let data: Record<string, unknown> | undefined;
  try {
    const snap = await admin.firestore().collection(TENANTS).doc(tenantId).get();
    data = snap?.exists ? (snap.data() as Record<string, unknown> | undefined) : undefined;
  } catch (err) {
    if (!isDefault) throw err;
    data = undefined;
  }
  const state = featureState(data, isDefault);
  cache.set(tenantId, { state, at: Date.now() });
  return state;
}

/** Refuses a callable when the current company doesn't have the feature on. */
export async function assertFeature(feature: FeatureId): Promise<void> {
  if (hasFeature(await tenantFeatures(), feature)) return;
  throw new HttpsError("failed-precondition", `${FEATURES[feature].label}: não está disponível nesta empresa.`);
}

/** For tests. */
export const clearTenantFeaturesCache = () => cache.clear();
