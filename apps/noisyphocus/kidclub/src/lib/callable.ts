import { getFunctions, httpsCallable, connectFunctionsEmulator } from 'firebase/functions';
import { getApp } from 'firebase/app';
import { TENANT_ID } from './tenant';
import { withTenant } from './callableData';

const fns = getFunctions(getApp(), 'europe-west3');

// Only use emulator when running the local dev server (vite), not in any built/deployed mode.
if (import.meta.env.MODE === 'development') {
  connectFunctionsEmulator(fns, 'localhost', 5001);
}

/**
 * A callable function, called for the current company: `tenantId` is added to
 * whatever the caller sends (functions/src/kidclub/tenant.ts reads it; without
 * it a function works on Arco-Íris). A call with no data sends just the company.
 */
export function callable<TData = unknown, TResult = unknown>(name: string) {
  const fn = httpsCallable<unknown, TResult>(fns, name);
  return (data?: TData) => fn(withTenant(data, TENANT_ID));
}
