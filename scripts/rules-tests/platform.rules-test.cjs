// Firestore rules test for the KidClub platform in the NoisySource projects
// (firebase/noisysource/firestore.rules, platform_*).
//
// Three kinds of people: the platform's owner (admin@noisysource.com), a
// company's members (the verified addresses in its account) and parents (any
// verified account). A company must never read or change another company's
// account, offers or bookings; a parent must never create a booking or set a
// price; nobody but the owner changes a plan.
// Run: pnpm test:rules:platform (needs Java).
const { initializeApp } = require('firebase/app');
const {
  getFirestore, connectFirestoreEmulator, doc, collection, getDoc, getDocs, setDoc, updateDoc, deleteDoc, query, where,
  terminate,
} = require('firebase/firestore');

const PROJECT = 'demo-kidclub-rules';
const HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8089';

function client(name, email, verified) {
  const db = getFirestore(initializeApp({ projectId: PROJECT, apiKey: 'test' }, name));
  const [host, port] = HOST.split(':');
  const token = { sub: `${name}-uid`, user_id: `${name}-uid` };
  if (email) token.email = email;
  if (verified !== undefined) token.email_verified = verified;
  connectFirestoreEmulator(db, host, Number(port), { mockUserToken: token });
  return db;
}

let failures = 0;
async function expect(outcome, label, fn) {
  let got;
  try { await fn(); got = 'allowed'; } catch (e) { got = e.code === 'permission-denied' ? 'denied' : `error:${e.code}`; }
  const ok = got === outcome;
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  expected ${outcome.padEnd(7)} got ${got.padEnd(7)}  ${label}`);
}

// Writes a document past the rules, as the Admin SDK does in the functions.
const value = (v) => {
  if (v === null) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(value) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, value(x)])) } };
};
async function seed(path, data) {
  const res = await fetch(`http://${HOST}/v1/projects/${PROJECT}/databases/(default)/documents/${path}`, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify(value(data).mapValue),
  });
  if (!res.ok) throw new Error(`seed ${path}: ${res.status} ${await res.text()}`);
}

const offer = (companyId, over = {}) => ({
  companyId, service: 'transport', title: 'Carrinha', description: '', active: true,
  pricing: { kind: 'per_unit', unitCents: 700 }, vat: 6, areas: ['Coimbra'],
  minChildren: null, maxChildren: null, spotsLeft: 3, ...over,
});
const booking = (companyId, parentUid, over = {}) => ({
  companyId, companyName: 'X', offerId: 'o', offerTitle: 'Carrinha', service: 'transport',
  request: { area: 'Coimbra', children: 1 }, priceCents: 28000, priceNote: '', period: 'month', vat: 6,
  status: 'requested', parentUid, parentEmail: 'p@example.com', parentName: 'P', parentPhone: '912345678',
  companyNote: '', ...over,
});

(async () => {
  const owner = client('owner', 'admin@noisysource.com', true);
  const ownerUnverified = client('owner-unverified', 'admin@noisysource.com', false);
  const ana = client('ana', 'ana@girassol.example', true); // member of company a
  const rui = client('rui', 'rui@rota.example', true); // member of company b
  const fake = client('fake-ana', 'ana@girassol.example', false); // same address, not verified
  const parent = client('parent', 'maria@example.com', true);
  const other = client('other', 'joao@example.com', true);
  const anon = client('anon');

  // ── The owner sets the platform up ──
  await expect('allowed', 'owner switches the platform on', () => setDoc(doc(owner, 'platform_config/settings'), { enabled: true }));
  for (const [id, member] of [['a', 'ana@girassol.example'], ['b', 'rui@rota.example']]) {
    await expect('allowed', `owner creates company ${id}`, () => setDoc(doc(owner, `platform_companies/${id}`), {
      name: `Company ${id}`, description: '', area: 'Coimbra', color: '#000000', modules: ['transport'], status: 'active', demo: true,
    }));
    await expect('allowed', `owner creates account ${id}`, () => setDoc(doc(owner, `platform_accounts/${id}`), {
      plan: 'starter', addOns: ['transport'], available: ['transport', 'study_room', 'quotes'], activeChildren: 0, contactEmail: '', members: [member],
    }));
  }
  await expect('allowed', 'owner creates an offer for a', () => setDoc(doc(owner, 'platform_offers/a1'), offer('a')));
  await expect('allowed', 'owner creates an offer for b', () => setDoc(doc(owner, 'platform_offers/b1'), offer('b')));
  await expect('denied', 'unverified owner address writes settings', () => setDoc(doc(ownerUnverified, 'platform_config/settings'), { enabled: false }));

  // ── The catalogue: any verified account reads, nobody else ──
  await expect('allowed', 'parent lists companies', () => getDocs(collection(parent, 'platform_companies')));
  await expect('allowed', 'parent lists offers', () => getDocs(collection(parent, 'platform_offers')));
  await expect('allowed', 'parent reads the switch', () => getDoc(doc(parent, 'platform_config/settings')));
  await expect('denied', 'signed-out visitor lists companies', () => getDocs(collection(anon, 'platform_companies')));
  await expect('denied', 'unverified account lists offers', () => getDocs(collection(fake, 'platform_offers')));
  await expect('denied', 'parent switches the platform off', () => setDoc(doc(parent, 'platform_config/settings'), { enabled: false }));

  // ── Accounts: the owner writes, the company's members read their own ──
  await expect('allowed', 'member reads own account', () => getDoc(doc(ana, 'platform_accounts/a')));
  await expect('allowed', 'member finds own accounts', () =>
    getDocs(query(collection(ana, 'platform_accounts'), where('members', 'array-contains', 'ana@girassol.example'))));
  await expect('denied', "member reads another company's account", () => getDoc(doc(ana, 'platform_accounts/b')));
  await expect('denied', 'member lists every account', () => getDocs(collection(ana, 'platform_accounts')));
  await expect('denied', 'parent reads an account', () => getDoc(doc(parent, 'platform_accounts/a')));
  await expect('denied', 'member upgrades own plan', () => updateDoc(doc(ana, 'platform_accounts/a'), { plan: 'pro' }));
  await expect('denied', 'member adds a member', () => updateDoc(doc(ana, 'platform_accounts/a'), { members: ['ana@girassol.example', 'x@y.z'] }));
  await expect('denied', 'unverified account with a member address reads the account', () => getDoc(doc(fake, 'platform_accounts/a')));

  // ── Company profile and modules ──
  await expect('allowed', 'member edits own profile', () => updateDoc(doc(ana, 'platform_companies/a'), { name: 'Girassol', description: 'Olá' }));
  await expect('allowed', 'member switches on a module its account has', () => updateDoc(doc(ana, 'platform_companies/a'), { modules: ['transport', 'study_room'] }));
  await expect('denied', "member switches on a module its account doesn't have", () => updateDoc(doc(ana, 'platform_companies/a'), { modules: ['transport', 'api'] }));
  await expect('denied', 'member un-pauses / changes status', () => updateDoc(doc(ana, 'platform_companies/a'), { status: 'paused' }));
  await expect('denied', 'member clears the demo flag', () => updateDoc(doc(ana, 'platform_companies/a'), { demo: false }));
  await expect('denied', 'member empties the name', () => updateDoc(doc(ana, 'platform_companies/a'), { name: '' }));
  await expect('denied', "member edits another company's profile", () => updateDoc(doc(ana, 'platform_companies/b'), { name: 'Mine now' }));
  await expect('denied', 'member creates a company', () => setDoc(doc(ana, 'platform_companies/c'), { name: 'C', modules: [] }));
  await expect('denied', 'member deletes own company', () => deleteDoc(doc(ana, 'platform_companies/a')));
  await expect('denied', 'parent edits a company', () => updateDoc(doc(parent, 'platform_companies/a'), { name: 'x' }));
  await expect('denied', 'unverified account with a member address edits the company', () => updateDoc(doc(fake, 'platform_companies/a'), { name: 'x' }));

  // ── Offers ──
  await expect('allowed', 'member creates an offer', () => setDoc(doc(ana, 'platform_offers/a2'), offer('a', { pricing: { kind: 'quote' } })));
  await expect('allowed', 'member edits own offer', () => setDoc(doc(ana, 'platform_offers/a1'), offer('a', { spotsLeft: 0 })));
  await expect('allowed', 'member deletes own offer', () => deleteDoc(doc(ana, 'platform_offers/a2')));
  await expect('denied', 'member creates an offer for another company', () => setDoc(doc(ana, 'platform_offers/b2'), offer('b')));
  await expect('denied', "member edits another company's offer", () => setDoc(doc(ana, 'platform_offers/b1'), offer('b', { active: false })));
  await expect('denied', "member takes over another company's offer", () => setDoc(doc(ana, 'platform_offers/b1'), offer('a')));
  await expect('denied', 'member moves own offer to another company', () => setDoc(doc(ana, 'platform_offers/a1'), offer('b')));
  await expect('denied', "member deletes another company's offer", () => deleteDoc(doc(ana, 'platform_offers/b1')));
  await expect('denied', 'member writes a negative price', () => setDoc(doc(ana, 'platform_offers/a1'), offer('a', { pricing: { kind: 'per_unit', unitCents: -1 } })));
  await expect('denied', 'member writes an unknown price rule', () => setDoc(doc(ana, 'platform_offers/a1'), offer('a', { pricing: { kind: 'free' } })));
  await expect('denied', 'member writes an unknown service', () => setDoc(doc(ana, 'platform_offers/a1'), offer('a', { service: 'taxi' })));
  await expect('denied', 'member writes an extra field', () => setDoc(doc(ana, 'platform_offers/a1'), offer('a', { featured: true })));
  await expect('denied', 'parent creates an offer', () => setDoc(doc(parent, 'platform_offers/p1'), offer('a')));

  // ── Bookings: created by the function only ──
  await expect('denied', 'parent creates a booking', () => setDoc(doc(parent, 'platform_bookings/x'), booking('a', 'parent-uid', { priceCents: 1 })));
  await expect('denied', 'member creates a booking', () => setDoc(doc(ana, 'platform_bookings/x'), booking('a', 'parent-uid')));
  await expect('denied', 'owner creates a booking from a client', () => setDoc(doc(owner, 'platform_bookings/x'), booking('a', 'parent-uid')));

  // What platformCreateBooking would have written (the emulator's "owner"
  // token skips the rules, like the Admin SDK).
  await seed('platform_bookings/k1', booking('a', 'parent-uid'));
  await seed('platform_bookings/k2', booking('b', 'parent-uid'));
  await seed('platform_bookings/k3', booking('a', 'other-uid'));
  await seed('platform_bookings/k4', booking('a', 'parent-uid', { status: 'cancelled' }));

  await expect('allowed', 'parent reads own booking', () => getDoc(doc(parent, 'platform_bookings/k1')));
  await expect('allowed', 'parent lists own bookings', () => getDocs(query(collection(parent, 'platform_bookings'), where('parentUid', '==', 'parent-uid'))));
  await expect('denied', "parent reads another parent's booking", () => getDoc(doc(parent, 'platform_bookings/k3')));
  await expect('denied', 'parent lists every booking', () => getDocs(collection(parent, 'platform_bookings')));
  await expect('allowed', "member reads own company's booking", () => getDoc(doc(ana, 'platform_bookings/k1')));
  await expect('allowed', "member lists own company's bookings", () => getDocs(query(collection(ana, 'platform_bookings'), where('companyId', '==', 'a'))));
  await expect('denied', "member reads another company's booking", () => getDoc(doc(ana, 'platform_bookings/k2')));
  await expect('denied', "member lists another company's bookings", () => getDocs(query(collection(ana, 'platform_bookings'), where('companyId', '==', 'b'))));
  await expect('denied', 'unverified account with a member address reads a booking', () => getDoc(doc(fake, 'platform_bookings/k1')));
  await expect('allowed', 'owner lists every booking', () => getDocs(collection(owner, 'platform_bookings')));

  await expect('denied', 'parent changes own price', () => updateDoc(doc(parent, 'platform_bookings/k1'), { priceCents: 1 }));
  await expect('denied', 'parent confirms own booking', () => updateDoc(doc(parent, 'platform_bookings/k1'), { status: 'confirmed' }));
  await expect('denied', "parent cancels another parent's booking", () => updateDoc(doc(parent, 'platform_bookings/k3'), { status: 'cancelled' }));
  await expect('denied', 'member changes the price', () => updateDoc(doc(ana, 'platform_bookings/k1'), { priceCents: 99900 }));
  await expect('denied', 'member moves a booking to another company', () => updateDoc(doc(ana, 'platform_bookings/k1'), { companyId: 'b' }));
  await expect('denied', "member confirms another company's booking", () => updateDoc(doc(ana, 'platform_bookings/k2'), { status: 'confirmed', companyNote: '' }));
  await expect('denied', 'member cancels for the parent', () => updateDoc(doc(ana, 'platform_bookings/k1'), { status: 'cancelled', companyNote: '' }));
  await expect('denied', 'member reopens a cancelled booking', () => updateDoc(doc(ana, 'platform_bookings/k4'), { status: 'confirmed', companyNote: '' }));
  await expect('denied', 'member deletes a booking', () => deleteDoc(doc(ana, 'platform_bookings/k1')));
  await expect('allowed', 'member confirms a booking, with a note', () => updateDoc(doc(ana, 'platform_bookings/k1'), { status: 'confirmed', companyNote: 'Começa na segunda.' }));
  await expect('allowed', 'member declines a booking', () => updateDoc(doc(ana, 'platform_bookings/k3'), { status: 'declined', companyNote: '' }));
  await expect('allowed', 'parent cancels own booking', () => updateDoc(doc(parent, 'platform_bookings/k1'), { status: 'cancelled' }));
  await expect('denied', 'parent cancels a declined booking again', () => updateDoc(doc(other, 'platform_bookings/k3'), { status: 'cancelled' }));
  await expect('denied', 'parent un-cancels', () => updateDoc(doc(parent, 'platform_bookings/k1'), { status: 'requested' }));
  await expect('allowed', 'owner deletes a booking (clearing the demo)', () => deleteDoc(doc(owner, 'platform_bookings/k4')));

  // A member removed from the account loses the company at once.
  await expect('allowed', 'owner removes the member', () => updateDoc(doc(owner, 'platform_accounts/a'), { members: [] }));
  await expect('denied', 'removed member edits the profile', () => updateDoc(doc(ana, 'platform_companies/a'), { name: 'Still mine?' }));
  await expect('denied', 'removed member reads a booking', () => getDoc(doc(ana, 'platform_bookings/k3')));
  await expect('denied', 'removed member edits an offer', () => setDoc(doc(ana, 'platform_offers/a1'), offer('a')));

  if (failures) {
    console.log(`\n${failures} FAILED`);
  } else {
    console.log('\nAll platform rules checks passed.');
  }
  await Promise.all([owner, ownerUnverified, ana, rui, fake, parent, other, anon].map((d) => terminate(d)));
  process.exit(failures ? 1 : 0);
})();
