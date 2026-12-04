import type {
  Account, Booking, BookingStatus, Company, ModuleId, Offer, Option, ServiceRequest, ServiceType,
} from '@shared/lib/platform';

/** Who is using the app. In the demonstration it is one invented person who may open every side. */
export interface Session {
  mode: 'demo' | 'live';
  uid: string;
  email: string;
  name: string;
  isAdmin: boolean;
}

/** Everything the session may see. Bookings: its own, its companies', or all (the owner). */
export interface Data {
  /** The owner's switch: bookings can be made. */
  enabled: boolean;
  companies: Company[];
  offers: Offer[];
  /** By company id: the accounts this session may read (its own companies'; all, for the owner). */
  accounts: Record<string, Account>;
  bookings: Booking[];
}

export const EMPTY: Data = { enabled: false, companies: [], offers: [], accounts: {}, bookings: [] };

export type OfferFields = Omit<Offer, 'id' | 'companyId'>;
export type ProfileFields = Pick<Company, 'name' | 'description' | 'area' | 'color'>;

/**
 * The app's data, behind one interface with two implementations: Firestore
 * (firestoreStore.ts, the real thing, under the rules) and the browser
 * (localStore.ts, the demonstration: mock companies, nothing leaves the page).
 */
export interface Store {
  subscribe(session: Session, onData: (d: Data) => void, onError: (e: unknown) => void): () => void;
  createBooking(session: Session, option: Option, service: ServiceType, request: ServiceRequest, contact: { name: string; phone: string }): Promise<void>;
  setBookingStatus(id: string, status: BookingStatus, companyNote?: string): Promise<void>;
  saveProfile(companyId: string, profile: ProfileFields): Promise<void>;
  setModules(companyId: string, modules: ModuleId[]): Promise<void>;
  saveOffer(companyId: string, offerId: string | null, fields: OfferFields): Promise<void>;
  deleteOffer(offerId: string): Promise<void>;
  // The owner's:
  createCompany(profile: ProfileFields, account: Account): Promise<string>;
  /** Saves the account and drops the modules the company no longer has. */
  saveAccount(company: Company, account: Account): Promise<void>;
  setCompanyStatus(companyId: string, status: Company['status']): Promise<void>;
  deleteCompany(companyId: string): Promise<void>;
  setEnabled(enabled: boolean): Promise<void>;
  seedDemo(): Promise<void>;
  clearDemo(): Promise<void>;
}

export const newId = (name: string) =>
  `${name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'empresa'}-${Math.random().toString(36).slice(2, 7)}`;
