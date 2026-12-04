import { addDoc, collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { brandFrom, type TenantBrand } from '@shared/lib/tenant';
import { db } from './firebase';
import { col } from './db';

// A parent who comes here from another company (lib/tenant.ts, FROM_TENANT_ID)
// can reuse what they already told that one: their own profile and their own
// children. Everything read here is the parent's own record in the other
// company (the rules allow a person their own family and children, nothing
// else), and it is copied only when they ask. Each company keeps its own copy:
// nothing links the two afterwards.

const other = (tenantId: string, name: string) => collection(doc(db, '_apps', tenantId), name);

export async function companyBrand(tenantId: string): Promise<TenantBrand> {
  const snap = await getDoc(doc(db, 'tenants', tenantId));
  return brandFrom(tenantId, snap.exists() ? snap.data() : undefined);
}

export interface OriginProfile {
  name: string;
  phone: string;
  nif: string;
  nifOptOut: boolean;
  street: string;
  city: string;
  postalCode: string;
}

/** The parent's completed profile in another company, or null. */
export async function originProfile(tenantId: string, uid: string): Promise<OriginProfile | null> {
  const snap = await getDocs(query(other(tenantId, 'families'), where('primaryContact.userId', '==', uid)));
  const fam = snap.docs.map((d) => d.data()).find((f) => f.profileComplete === true);
  if (!fam) return null;
  const text = (v: unknown) => (typeof v === 'string' ? v : '');
  return {
    name: text(fam.primaryContact?.name),
    phone: text(fam.primaryContact?.phone),
    nif: text(fam.nif),
    nifOptOut: !fam.nif && fam.nifOptOut === true,
    street: text(fam.billingAddress?.street),
    city: text(fam.billingAddress?.city),
    postalCode: text(fam.billingAddress?.postalCode),
  };
}

/** What is copied of a child: who they are and what a carer must know. Nothing a company added about them. */
const CHILD_FIELDS = ['firstName', 'lastName', 'dateOfBirth', 'age', 'schoolName', 'schoolYear', 'schoolGrade', 'medicalNotes', 'allergies', 'notes'] as const;

export interface OriginChild { id: string; firstName: string; lastName: string; data: Record<string, unknown> }

/** The parent's own active children in another company. */
export async function originChildren(tenantId: string, uid: string): Promise<OriginChild[]> {
  const snap = await getDocs(query(other(tenantId, 'children'), where('userId', '==', uid)));
  return snap.docs
    .filter((d) => (d.data().status ?? 'active') === 'active' && d.data().firstName)
    .map((d) => ({ id: d.id, firstName: String(d.data().firstName), lastName: String(d.data().lastName ?? ''), data: d.data() }));
}

export const childKey = (c: { firstName: string; lastName: string }) => `${c.firstName} ${c.lastName}`.trim().toLowerCase();

/** Creates the chosen children in this company's family. Returns how many. */
export async function copyChildren(familyId: string, uid: string, children: OriginChild[]): Promise<number> {
  for (const child of children) {
    const copy: Record<string, unknown> = { familyId, userId: uid, status: 'active', createdAt: new Date(), updatedAt: new Date() };
    for (const field of CHILD_FIELDS) {
      const value = child.data[field];
      if (value !== undefined && value !== null && value !== '') copy[field] = value;
    }
    await addDoc(col('children'), copy);
  }
  return children.length;
}
