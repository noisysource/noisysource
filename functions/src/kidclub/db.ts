import * as admin from "firebase-admin";
import { currentTenant } from "./tenant";

if (!admin.apps.length) admin.initializeApp();
const db = admin.firestore();

/** The current company's root document, `_apps/{tenantId}` (see tenant.ts). */
export const appRoot = () => db.doc(`_apps/${currentTenant()}`);
/** A collection of the current company. Resolved at each call: never keep the result across requests. */
export const appCol = (name: string) => appRoot().collection(name);
