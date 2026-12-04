import { collection, doc } from 'firebase/firestore';
import { db } from './firebase';
import { TENANT_ID } from './tenant';

// Everything the app reads or writes is the current company's: `_apps/{tenantId}/...`
// (`_apps/arcoiris` for Arco-Íris). See lib/tenant.ts.
const APP_ROOT = doc(db, '_apps', TENANT_ID);

export const col = (name: string) => collection(APP_ROOT, name);
export const docRef = (colName: string, docId: string) => doc(collection(APP_ROOT, colName), docId);
