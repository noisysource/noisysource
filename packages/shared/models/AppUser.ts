import { Timestamp } from "firebase/firestore";
import { Role } from "./Roles";

export interface AppUser {
  uid: string;
  email: string;
  name: string;
  createdAt: Timestamp;
  lastLogin?: Timestamp;
  active?: boolean;
  roles: Partial<Record<Role, boolean>>;
  /** The companies this person is staff of, other than Arco-Íris (which is
   *  `roles.rainbowAdmin`): `{ [tenantId]: 'admin' }`. Only the owner writes it. */
  tenants?: Record<string, string>;
}