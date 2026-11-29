import {
  bookingFrom, demoCompanies, quoteOffer, type Account, type Booking, type Company, type Offer,
} from '@shared/lib/platform';
import { newId, type Data, type Store } from './store';

// The demonstration: the same app on data kept in this browser. It starts with
// the mock companies, and everything a visitor does stays on their device.
const KEY = 'kidclub-platform-demo-v1';

function initial(): Data {
  const demo = demoCompanies();
  const accounts: Record<string, Account> = {};
  for (const d of demo) accounts[d.company.id] = d.account;
  return {
    enabled: true,
    companies: demo.map((d) => d.company),
    offers: demo.flatMap((d) => d.offers.map((o) => ({ ...o, companyId: d.company.id }))),
    accounts,
    bookings: [],
  };
}

function load(): Data {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as Data;
  } catch { /* private mode, or a broken value: start over */ }
  return initial();
}

let state: Data | null = null;
const listeners = new Set<(d: Data) => void>();

function change(fn: (d: Data) => Data): void {
  state = fn(state ?? load());
  try { window.localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* kept in memory only */ }
  for (const l of listeners) l(state);
}
const patch = <T extends { id: string }>(list: T[], id: string, fields: Partial<T>) =>
  list.map((x) => (x.id === id ? { ...x, ...fields } : x));

export const localStore: Store = {
  subscribe(_session, onData) {
    state ??= load();
    listeners.add(onData);
    onData(state);
    return () => { listeners.delete(onData); };
  },
  async createBooking(session, option, service, request, contact) {
    const d = state ?? load();
    const offer = d.offers.find((o) => o.id === option.offerId);
    const company = d.companies.find((c) => c.id === option.companyId);
    if (!offer || !company) throw new Error('Este serviço já não existe.');
    // The same check the function makes, so the demonstration behaves like the real thing.
    const quote = quoteOffer(offer, company, request);
    if ('reason' in quote) throw new Error(quote.reason);
    if (quote.option.priceCents !== option.priceCents) throw new Error('O preço deste serviço mudou. Veja as opções outra vez.');
    const now = Date.now();
    const booking: Booking = {
      id: newId('pedido'), ...bookingFrom(quote.option, service, request),
      parentUid: session.uid, parentEmail: session.email, parentName: contact.name, parentPhone: contact.phone,
      createdAt: now, updatedAt: now,
    };
    change((s) => ({ ...s, bookings: [booking, ...s.bookings] }));
  },
  async setBookingStatus(id, status, companyNote) {
    change((s) => ({ ...s, bookings: patch(s.bookings, id, { status, updatedAt: Date.now(), ...(companyNote === undefined ? {} : { companyNote }) }) }));
  },
  async saveProfile(companyId, profile) {
    change((s) => ({ ...s, companies: patch(s.companies, companyId, profile) }));
  },
  async setModules(companyId, modules) {
    change((s) => ({ ...s, companies: patch(s.companies, companyId, { modules }) }));
  },
  async saveOffer(companyId, offerId, fields) {
    change((s) => offerId
      ? { ...s, offers: patch(s.offers, offerId, fields) }
      : { ...s, offers: [...s.offers, { ...fields, id: newId(fields.title), companyId } as Offer] });
  },
  async deleteOffer(offerId) {
    change((s) => ({ ...s, offers: s.offers.filter((o) => o.id !== offerId) }));
  },
  async createCompany(profile, account) {
    const id = newId(profile.name);
    const company: Company = { id, ...profile, modules: [], status: 'active', demo: true };
    change((s) => ({ ...s, companies: [...s.companies, company], accounts: { ...s.accounts, [id]: account } }));
    return id;
  },
  async saveAccount(company, account) {
    change((s) => ({
      ...s,
      accounts: { ...s.accounts, [company.id]: account },
      companies: patch(s.companies, company.id, { modules: company.modules.filter((m) => account.available.includes(m)) }),
    }));
  },
  async setCompanyStatus(companyId, status) {
    change((s) => ({ ...s, companies: patch(s.companies, companyId, { status }) }));
  },
  async deleteCompany(companyId) {
    change((s) => {
      const accounts = { ...s.accounts };
      delete accounts[companyId];
      return {
        ...s, accounts,
        companies: s.companies.filter((c) => c.id !== companyId),
        offers: s.offers.filter((o) => o.companyId !== companyId),
        bookings: s.bookings.filter((b) => b.companyId !== companyId),
      };
    });
  },
  async setEnabled(enabled) {
    change((s) => ({ ...s, enabled }));
  },
  async seedDemo() {
    change(() => initial());
  },
  async clearDemo() {
    change((s) => ({ ...s, companies: [], offers: [], accounts: {}, bookings: [] }));
  },
};
