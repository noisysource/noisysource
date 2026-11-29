import {
  collection, deleteDoc, doc, getDocs, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where, writeBatch,
  type DocumentData, type Query, type QueryDocumentSnapshot, type Timestamp, type Unsubscribe,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { demoCompanies, type Account, type Booking, type Company, type Offer } from '@shared/lib/platform';
import { db, fns } from './firebase';
import { EMPTY, newId, type Data, type Store } from './store';

// The real thing: Firestore under the platform_* rules
// (firebase/noisysource/firestore.rules). A parent listens to the catalogue and
// their own bookings; a company's member also to its account and bookings; the
// owner to everything. Bookings are created by the platformCreateBooking
// function, never from here.
const COMPANIES = 'platform_companies';
const ACCOUNTS = 'platform_accounts';
const OFFERS = 'platform_offers';
const BOOKINGS = 'platform_bookings';
const SETTINGS = 'platform_config/settings';

const ms = (v: unknown): number => (v && typeof (v as Timestamp).toMillis === 'function' ? (v as Timestamp).toMillis() : 0);
const withId = <T>(s: QueryDocumentSnapshot<DocumentData>) => ({ id: s.id, ...s.data() }) as T;
const toBooking = (s: QueryDocumentSnapshot<DocumentData>): Booking => {
  const d = s.data();
  return { ...(d as Booking), id: s.id, createdAt: ms(d.createdAt), updatedAt: ms(d.updatedAt) };
};

export const firestoreStore: Store = {
  subscribe(session, onData, onError) {
    let data: Data = EMPTY;
    const bookings = new Map<string, Booking[]>(); // by listener
    const emit = (part: Partial<Data>) => {
      data = { ...data, ...part };
      const seen = new Map<string, Booking>();
      for (const list of bookings.values()) for (const b of list) seen.set(b.id, b);
      onData({ ...data, bookings: [...seen.values()].sort((a, b) => b.createdAt - a.createdAt) });
    };
    const watchBookings = (key: string, q: Query<DocumentData>): Unsubscribe =>
      onSnapshot(q, (snap) => {
        bookings.set(key, snap.docs.map(toBooking));
        emit({});
      }, onError);

    const subs: Unsubscribe[] = [
      onSnapshot(doc(db, SETTINGS), (s) => emit({ enabled: s.data()?.enabled === true }), onError),
      onSnapshot(collection(db, COMPANIES), (s) => emit({ companies: s.docs.map((d) => withId<Company>(d)).sort((a, b) => a.name.localeCompare(b.name, 'pt')) }), onError),
      onSnapshot(collection(db, OFFERS), (s) => emit({ offers: s.docs.map((d) => withId<Offer>(d)) }), onError),
    ];

    // The company bookings a member may read change with the accounts they are in.
    const perCompany = new Map<string, Unsubscribe>();
    const onAccounts = (docs: QueryDocumentSnapshot<DocumentData>[]) => {
      const accounts: Record<string, Account> = {};
      for (const d of docs) accounts[d.id] = d.data() as Account;
      if (!session.isAdmin) {
        for (const [id, stop] of perCompany) {
          if (!accounts[id]) { stop(); perCompany.delete(id); bookings.delete(`company:${id}`); }
        }
        for (const id of Object.keys(accounts)) {
          if (!perCompany.has(id)) {
            perCompany.set(id, watchBookings(`company:${id}`, query(collection(db, BOOKINGS), where('companyId', '==', id))));
          }
        }
      }
      emit({ accounts });
    };

    if (session.isAdmin) {
      subs.push(onSnapshot(collection(db, ACCOUNTS), (s) => onAccounts(s.docs), onError));
      subs.push(watchBookings('all', collection(db, BOOKINGS)));
    } else {
      subs.push(onSnapshot(query(collection(db, ACCOUNTS), where('members', 'array-contains', session.email)), (s) => onAccounts(s.docs), onError));
      subs.push(watchBookings('mine', query(collection(db, BOOKINGS), where('parentUid', '==', session.uid))));
    }
    return () => {
      for (const s of subs) s();
      for (const s of perCompany.values()) s();
    };
  },

  async createBooking(_session, option, _service, request, contact) {
    await httpsCallable(fns, 'platformCreateBooking')({
      offerId: option.offerId, request, contact, expectedPriceCents: option.priceCents,
    });
  },
  async setBookingStatus(id, status, companyNote) {
    await updateDoc(doc(db, BOOKINGS, id), {
      status, updatedAt: serverTimestamp(), ...(companyNote === undefined ? {} : { companyNote }),
    });
  },
  async saveProfile(companyId, profile) {
    await updateDoc(doc(db, COMPANIES, companyId), { ...profile, updatedAt: serverTimestamp() });
  },
  async setModules(companyId, modules) {
    await updateDoc(doc(db, COMPANIES, companyId), { modules, updatedAt: serverTimestamp() });
  },
  async saveOffer(companyId, offerId, fields) {
    const ref = offerId ? doc(db, OFFERS, offerId) : doc(collection(db, OFFERS));
    await setDoc(ref, { ...fields, companyId, updatedAt: serverTimestamp() });
  },
  async deleteOffer(offerId) {
    await deleteDoc(doc(db, OFFERS, offerId));
  },

  async createCompany(profile, account) {
    const id = newId(profile.name);
    const batch = writeBatch(db);
    batch.set(doc(db, COMPANIES, id), { ...profile, modules: [], status: 'active', demo: false, updatedAt: serverTimestamp() });
    batch.set(doc(db, ACCOUNTS, id), { ...account, updatedAt: serverTimestamp() });
    await batch.commit();
    return id;
  },
  async saveAccount(company, account) {
    const batch = writeBatch(db);
    batch.set(doc(db, ACCOUNTS, company.id), { ...account, updatedAt: serverTimestamp() });
    batch.update(doc(db, COMPANIES, company.id), {
      modules: company.modules.filter((m) => account.available.includes(m)), updatedAt: serverTimestamp(),
    });
    await batch.commit();
  },
  async setCompanyStatus(companyId, status) {
    await updateDoc(doc(db, COMPANIES, companyId), { status, updatedAt: serverTimestamp() });
  },
  async deleteCompany(companyId) {
    await removeCompanies([companyId]);
  },
  async setEnabled(enabled) {
    await setDoc(doc(db, SETTINGS), { enabled, updatedAt: serverTimestamp() });
  },
  async seedDemo() {
    const batch = writeBatch(db);
    for (const d of demoCompanies()) {
      const { id, ...company } = d.company;
      batch.set(doc(db, COMPANIES, id), { ...company, updatedAt: serverTimestamp() });
      batch.set(doc(db, ACCOUNTS, id), { ...d.account, updatedAt: serverTimestamp() });
      for (const { id: offerId, ...offer } of d.offers) {
        batch.set(doc(db, OFFERS, offerId), { ...offer, companyId: id, updatedAt: serverTimestamp() });
      }
    }
    await batch.commit();
  },
  async clearDemo() {
    const snap = await getDocs(query(collection(db, COMPANIES), where('demo', '==', true)));
    await removeCompanies(snap.docs.map((d) => d.id));
  },
};

/** A company with its account, offers and bookings. The owner's alone (rules). */
async function removeCompanies(ids: string[]): Promise<void> {
  for (const id of ids) {
    const [offers, bookings] = await Promise.all([
      getDocs(query(collection(db, OFFERS), where('companyId', '==', id))),
      getDocs(query(collection(db, BOOKINGS), where('companyId', '==', id))),
    ]);
    const refs = [...offers.docs, ...bookings.docs].map((d) => d.ref);
    refs.push(doc(db, ACCOUNTS, id), doc(db, COMPANIES, id));
    for (let i = 0; i < refs.length; i += 400) {
      const batch = writeBatch(db);
      for (const ref of refs.slice(i, i + 400)) batch.delete(ref);
      await batch.commit();
    }
  }
}
