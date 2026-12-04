// Firestore rules test: KidClub serves several companies (firestore.rules,
// "Companies" and the `_apps/{tenantId}` block).
//
// Each company's data is `_apps/{tenantId}/...`. What must hold:
//   - one company's staff are nobody in another (Arco-Íris's admins included);
//   - a parent's access in one company says nothing about another;
//   - nothing can be read or written under an `_apps/<id>` that isn't a company;
//   - for Arco-Íris everything is as it was before companies existed;
//   - nobody can make themself staff: a person's own `users/{uid}` record, which
//     they create on first sign-in, can't carry a role or a company.
// Run: pnpm test:rules:tenants (needs Java for the emulator).
const { initializeApp } = require('firebase/app');
const {
  getFirestore, connectFirestoreEmulator, collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, query, where,
  terminate,
} = require('firebase/firestore');

const PROJECT = 'demo-kidclub-rules';
const HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
const BASE = `http://${HOST}/v1/projects/${PROJECT}/databases/(default)/documents`;

// Writes a document past the rules, as the Admin SDK does.
const value = (v) => {
  if (v === null) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(value) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, value(x)])) } };
};
async function seed(path, data) {
  const res = await fetch(`${BASE}/${path}`, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify(value(data).mapValue),
  });
  if (!res.ok) throw new Error(`seed ${path}: ${res.status} ${await res.text()}`);
}

const dbs = [];
function client(uid, email) {
  const db = getFirestore(initializeApp({ projectId: PROJECT, apiKey: 'test' }, uid || 'anon'));
  const [host, port] = HOST.split(':');
  connectFirestoreEmulator(db, host, Number(port), uid ? { mockUserToken: { sub: uid, user_id: uid, email, email_verified: true } } : {});
  dbs.push(db);
  return {
    db,
    col: (tenant, n) => collection(doc(db, '_apps', tenant), n),
    ref: (tenant, n, id) => doc(collection(doc(db, '_apps', tenant), n), id),
  };
}

let failures = 0;
async function expect(outcome, label, fn) {
  let got;
  try { await fn(); got = 'allowed'; } catch (e) { got = e.code === 'permission-denied' ? 'denied' : `error:${e.code}`; }
  const ok = got === outcome;
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  expected ${outcome.padEnd(7)} got ${got.padEnd(7)}  ${label}`);
}

const family = (uid) => ({ name: 'Família', primaryContact: { userId: uid, email: `${uid}@example.com` } });
const child = (uid) => ({ name: 'Criança', userId: uid, familyId: 'f1' });

(async () => {
  // Who is who
  await seed('users/arco-admin', { roles: { rainbowAdmin: true } });
  await seed('users/girassol-admin', { roles: { rainbowAdmin: false }, tenants: { girassol: 'admin' } });
  await seed('users/the-owner', { roles: { owner: true } });
  await seed('users/parent', { roles: { rainbowAdmin: false, finhubAdmin: false } });
  await seed('users/other', { roles: {} });
  await seed('users/girassol-parent', { roles: {}, tenants: { girassol: 'parent' } });
  // The companies: Arco-Íris needs no document; girassol has one; "ghost" has none.
  await seed('tenants/girassol', { name: 'Girassol Kids', active: true, allowed: ['transport', 'study_room'], enabled: ['transport'] });
  for (const t of ['arcoiris', 'girassol']) {
    await seed(`_apps/${t}/families/f-parent`, family('parent'));
    await seed(`_apps/${t}/families/f-other`, family('other'));
    await seed(`_apps/${t}/children/c-parent`, child('parent'));
    await seed(`_apps/${t}/children/c-other`, child('other'));
    await seed(`_apps/${t}/config/party`, { price: 100 });
    await seed(`_apps/${t}/config/featureFlags`, { transport: true });
    await seed(`_apps/${t}/settings/globals`, { senderEmail: 'x@example.com' });
  }
  // Data somebody managed to put under an id that isn't a company.
  await seed('_apps/ghost/families/f-parent', family('parent'));
  await seed('_apps/ghost/config/party', { price: 1 });

  const arcoAdmin = client('arco-admin', 'arco@example.com');
  const girassolAdmin = client('girassol-admin', 'girassol@example.com');
  const owner = client('the-owner', 'owner@example.com');
  const parent = client('parent', 'parent@example.com');
  const other = client('other', 'other@example.com');
  const girassolParent = client('girassol-parent', 'gp@example.com');
  const newcomer = client('newcomer', 'new@example.com');
  const anon = client(null);

  // ── Arco-Íris: as it was ──
  await expect('allowed', 'Arco-Íris admin lists Arco-Íris families', () => getDocs(arcoAdmin.col('arcoiris', 'families')));
  await expect('allowed', 'Arco-Íris admin edits an Arco-Íris child', () => updateDoc(arcoAdmin.ref('arcoiris', 'children', 'c-parent'), { name: 'Novo' }));
  await expect('allowed', 'Arco-Íris admin reads Arco-Íris settings', () => getDoc(arcoAdmin.ref('arcoiris', 'settings', 'globals')));
  await expect('allowed', 'parent reads own Arco-Íris family', () => getDoc(parent.ref('arcoiris', 'families', 'f-parent')));
  await expect('allowed', 'parent lists own Arco-Íris children', () => getDocs(query(parent.col('arcoiris', 'children'), where('userId', '==', 'parent'))));
  await expect('denied', "parent reads another family's record in Arco-Íris", () => getDoc(parent.ref('arcoiris', 'families', 'f-other')));
  await expect('denied', 'parent lists every Arco-Íris family', () => getDocs(parent.col('arcoiris', 'families')));
  await expect('allowed', 'visitor reads the Arco-Íris party prices', () => getDoc(anon.ref('arcoiris', 'config', 'party')));
  await expect('denied', 'visitor reads Arco-Íris feature flags', () => getDoc(anon.ref('arcoiris', 'config', 'featureFlags')));

  // ── One company's staff are nobody in another ──
  await expect('denied', 'Arco-Íris admin lists Girassol families', () => getDocs(arcoAdmin.col('girassol', 'families')));
  await expect('denied', 'Arco-Íris admin reads a Girassol child', () => getDoc(arcoAdmin.ref('girassol', 'children', 'c-parent')));
  await expect('denied', 'Arco-Íris admin reads Girassol settings', () => getDoc(arcoAdmin.ref('girassol', 'settings', 'globals')));
  await expect('denied', 'Arco-Íris admin writes Girassol config', () => setDoc(arcoAdmin.ref('girassol', 'config', 'featureFlags'), { transport: false }));
  await expect('allowed', 'Girassol admin lists Girassol families', () => getDocs(girassolAdmin.col('girassol', 'families')));
  await expect('allowed', 'Girassol admin edits a Girassol child', () => updateDoc(girassolAdmin.ref('girassol', 'children', 'c-parent'), { name: 'Novo' }));
  await expect('allowed', 'Girassol admin writes Girassol config', () => setDoc(girassolAdmin.ref('girassol', 'config', 'featureFlags'), { transport: false }));
  await expect('denied', 'Girassol admin lists Arco-Íris families', () => getDocs(girassolAdmin.col('arcoiris', 'families')));
  await expect('denied', 'Girassol admin reads an Arco-Íris child', () => getDoc(girassolAdmin.ref('arcoiris', 'children', 'c-parent')));
  await expect('denied', 'Girassol admin reads Arco-Íris settings', () => getDoc(girassolAdmin.ref('arcoiris', 'settings', 'globals')));
  await expect('denied', 'Girassol admin writes Arco-Íris config', () => setDoc(girassolAdmin.ref('arcoiris', 'config', 'featureFlags'), { transport: false }));
  await expect('denied', 'someone with tenants.girassol = "parent" is not Girassol staff', () => getDocs(girassolParent.col('girassol', 'families')));
  await expect('allowed', 'the owner lists Girassol families', () => getDocs(owner.col('girassol', 'families')));

  // ── Parents, per company ──
  await expect('allowed', 'parent reads own Girassol family', () => getDoc(parent.ref('girassol', 'families', 'f-parent')));
  await expect('denied', "parent reads another family's record in Girassol", () => getDoc(parent.ref('girassol', 'families', 'f-other')));
  await expect('allowed', 'parent lists own Girassol children', () => getDocs(query(parent.col('girassol', 'children'), where('userId', '==', 'parent'))));
  await expect('denied', "parent reads another parent's Girassol child", () => getDoc(parent.ref('girassol', 'children', 'c-other')));
  await expect('allowed', 'parent creates a family in Girassol', () => setDoc(parent.ref('girassol', 'families', 'f-new'), family('parent')));
  await expect('allowed', 'visitor reads the Girassol party prices', () => getDoc(anon.ref('girassol', 'config', 'party')));

  // ── An id that isn't a company ──
  await expect('denied', 'parent creates a family under an id that is no company', () => setDoc(parent.ref('ghost', 'families', 'f-new'), family('parent')));
  await expect('denied', 'parent reads "their" family under an id that is no company', () => getDoc(parent.ref('ghost', 'families', 'f-parent')));
  await expect('denied', 'visitor reads party prices under an id that is no company', () => getDoc(anon.ref('ghost', 'config', 'party')));
  await expect('denied', 'Arco-Íris admin reads under an id that is no company', () => getDocs(arcoAdmin.col('ghost', 'families')));

  // ── The list of companies ──
  await expect('allowed', 'visitor reads a company (its public face)', () => getDoc(doc(anon.db, 'tenants/girassol')));
  await expect('denied', 'parent creates a company', () => setDoc(doc(parent.db, 'tenants/mine'), { name: 'Mine' }));
  await expect('denied', 'Girassol admin edits Girassol in the list', () => updateDoc(doc(girassolAdmin.db, 'tenants/girassol'), { active: false }));
  await expect('denied', 'Arco-Íris admin creates a company', () => setDoc(doc(arcoAdmin.db, 'tenants/another'), { name: 'Another' }));
  await expect('allowed', 'the owner creates a company', () => setDoc(doc(owner.db, 'tenants/rota-junior'), { name: 'Rota Júnior', active: true }));
  await expect('allowed', 'parent creates a family in the company the owner just created', () => setDoc(parent.ref('rota-junior', 'families', 'f-new'), family('parent')));

  // ── Nobody makes themself staff ──
  const me = (c) => doc(c.db, 'users', 'newcomer');
  await expect('denied', 'newcomer creates own record as rainbowAdmin', () => setDoc(me(newcomer), { email: 'new@example.com', roles: { rainbowAdmin: true } }));
  await expect('denied', 'newcomer creates own record as owner', () => setDoc(me(newcomer), { roles: { owner: true, rainbowAdmin: false } }));
  await expect('denied', 'newcomer creates own record with a truthy non-boolean role', () => setDoc(me(newcomer), { roles: { owner: 'yes' } }));
  await expect('denied', 'newcomer creates own record with roles that is not a map', () => setDoc(me(newcomer), { roles: 'owner' }));
  await expect('denied', 'newcomer creates own record as a company admin', () => setDoc(me(newcomer), { roles: {}, tenants: { girassol: 'admin' } }));
  await expect('denied', "newcomer creates somebody else's record", () => setDoc(doc(newcomer.db, 'users', 'somebody'), { roles: {} }));
  await expect('allowed', 'newcomer creates own record as the app does (every role false)', () =>
    setDoc(me(newcomer), { uid: 'newcomer', email: 'new@example.com', name: null, roles: { rainbowAdmin: false, finhubAdmin: false }, createdAt: new Date() }));
  await expect('denied', 'newcomer then gives themself a role', () => updateDoc(me(newcomer), { 'roles.rainbowAdmin': true }));
  await expect('denied', 'newcomer then gives themself a company', () => updateDoc(me(newcomer), { tenants: { girassol: 'admin' } }));
  await expect('denied', 'newcomer deletes own record (to create it again)', () => deleteDoc(me(newcomer)));
  await expect('denied', 'newcomer, still nobody, lists Arco-Íris families', () => getDocs(newcomer.col('arcoiris', 'families')));
  await expect('allowed', 'the owner makes someone a company admin', () => updateDoc(doc(owner.db, 'users', 'other'), { tenants: { girassol: 'admin' } }));
  await expect('allowed', 'who then lists Girassol families', () => getDocs(other.col('girassol', 'families')));
  await expect('denied', 'and still not Arco-Íris families', () => getDocs(other.col('arcoiris', 'families')));

  // ── Features: what a company has on (tenants/{id}.allowed and .enabled) ──
  const sub = (uid) => ({ userId: uid, childId: 'c1', status: 'pending' });
  // Girassol: transport and study room allowed, only transport switched on.
  await expect('allowed', 'parent signs up for transport in Girassol (on)', () => setDoc(parent.ref('girassol', 'transportationSubscriptions', 't1'), sub('parent')));
  await expect('denied', 'parent signs up for the study room in Girassol (allowed, switched off)', () => setDoc(parent.ref('girassol', 'studyroom', 's1'), sub('parent')));
  await expect('denied', 'parent books a party in Girassol (not allowed)', () => setDoc(parent.ref('girassol', 'bookings', 'b1'), sub('parent')));
  await expect('allowed', 'Girassol staff still create a study room entry by hand', () => setDoc(girassolAdmin.ref('girassol', 'studyroom', 's-admin'), sub('someone')));
  // Arco-Íris, with no document: everything.
  await expect('allowed', 'parent signs up for the study room in Arco-Íris', () => setDoc(parent.ref('arcoiris', 'studyroom', 's1'), sub('parent')));
  await expect('allowed', 'parent signs up for transport in Arco-Íris', () => setDoc(parent.ref('arcoiris', 'transportationSubscriptions', 't1'), sub('parent')));
  await expect('allowed', 'parent books a party in Arco-Íris', () => setDoc(parent.ref('arcoiris', 'bookings', 'b1'), sub('parent')));
  // rota-junior was created above with neither list: nothing.
  await expect('denied', 'parent signs up for transport in a company with no features', () => setDoc(parent.ref('rota-junior', 'transportationSubscriptions', 't1'), sub('parent')));

  // Who changes them
  const girassolDoc = (c) => doc(c.db, 'tenants/girassol');
  await expect('allowed', 'Girassol staff switch the study room on (it is allowed)', () => updateDoc(girassolDoc(girassolAdmin), { enabled: ['transport', 'study_room'] }));
  await expect('allowed', 'parent now signs up for the study room in Girassol', () => setDoc(parent.ref('girassol', 'studyroom', 's1'), sub('parent')));
  await expect('denied', 'Girassol staff switch on a feature the platform did not give', () => updateDoc(girassolDoc(girassolAdmin), { enabled: ['transport', 'study_room', 'parties'] }));
  await expect('denied', 'Girassol staff give themselves a feature', () => updateDoc(girassolDoc(girassolAdmin), { allowed: ['transport', 'study_room', 'parties', 'online_payments'] }));
  await expect('denied', 'Girassol staff rename the company through the same door', () => updateDoc(girassolDoc(girassolAdmin), { enabled: ['transport'], name: 'Other' }));
  await expect('denied', 'Girassol staff switch the company off', () => updateDoc(girassolDoc(girassolAdmin), { active: false }));
  await expect('denied', "Arco-Íris staff switch Girassol's features", () => updateDoc(girassolDoc(arcoAdmin), { enabled: [] }));
  await expect('denied', "parent switches Girassol's features", () => updateDoc(girassolDoc(parent), { enabled: ['transport', 'study_room'] }));
  await expect('allowed', 'the owner takes transport away from Girassol', () => updateDoc(girassolDoc(owner), { allowed: ['study_room'], enabled: ['study_room'] }));
  await expect('denied', 'parent signs up for transport in Girassol after that', () => setDoc(parent.ref('girassol', 'transportationSubscriptions', 't2'), sub('parent')));

  // Arco-Íris can be given a document that switches something off.
  await expect('denied', 'Arco-Íris staff create the Arco-Íris document', () => setDoc(doc(arcoAdmin.db, 'tenants/arcoiris'), { enabled: [] }));
  await expect('allowed', 'the owner creates it, with camps off', () => setDoc(doc(owner.db, 'tenants/arcoiris'), { enabled: ['transport', 'study_room', 'parties'] }));
  await expect('allowed', 'parent still signs up for transport in Arco-Íris', () => setDoc(parent.ref('arcoiris', 'transportationSubscriptions', 't2'), sub('parent')));
  await expect('allowed', 'Arco-Íris staff switch parties off (allowed is everything by default)', () => updateDoc(doc(arcoAdmin.db, 'tenants/arcoiris'), { enabled: ['transport', 'study_room'] }));
  await expect('denied', 'parent books a party in Arco-Íris after that', () => setDoc(parent.ref('arcoiris', 'bookings', 'b2'), sub('parent')));
  await expect('allowed', 'Arco-Íris staff switch parties back on', () => updateDoc(doc(arcoAdmin.db, 'tenants/arcoiris'), { enabled: ['transport', 'study_room', 'parties', 'camps'] }));
  await expect('allowed', 'parent books a party in Arco-Íris again', () => setDoc(parent.ref('arcoiris', 'bookings', 'b2'), sub('parent')));
  await expect('denied', "Girassol staff switch Arco-Íris's features", () => updateDoc(doc(girassolAdmin.db, 'tenants/arcoiris'), { enabled: [] }));

  console.log(failures ? `\n${failures} FAILED` : '\nAll company (tenant) rules checks passed.');
  await Promise.all(dbs.map((d) => terminate(d)));
  process.exit(failures ? 1 : 0);
})();
