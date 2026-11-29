// Firestore rules test: nobody makes themself staff (firestore.rules, /users).
//
// A person creates their own `users/{uid}` record on first sign-in. Staff
// roles live in that record (`roles.rainbowAdmin`, `roles.owner`, ...), and
// both the rules and the functions read them from there. So the record a
// person creates for themself must not carry a role, and they must not be
// able to change it afterwards. Roles are given by the owner.
// Run: pnpm test:rules:users (needs Java for the emulator).
const { initializeApp } = require('firebase/app');
const {
  getFirestore, connectFirestoreEmulator, collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, terminate,
} = require('firebase/firestore');

const PROJECT = 'demo-kidclub-rules';
const HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
const BASE = `http://${HOST}/v1/projects/${PROJECT}/databases/(default)/documents`;

async function seed(path, fields) {
  const res = await fetch(`${BASE}/${path}`, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) throw new Error(`seed ${path}: ${res.status} ${await res.text()}`);
}
const bool = (v) => ({ booleanValue: v });
const map = (fields) => ({ mapValue: { fields } });

const dbs = [];
function client(uid) {
  const db = getFirestore(initializeApp({ projectId: PROJECT, apiKey: 'test' }, uid));
  const [host, port] = HOST.split(':');
  connectFirestoreEmulator(db, host, Number(port), { mockUserToken: { sub: uid, user_id: uid, email: `${uid}@example.com` } });
  dbs.push(db);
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

(async () => {
  await seed('users/the-owner', { roles: map({ owner: bool(true) }) });
  await seed('users/existing', { roles: map({ rainbowAdmin: bool(false), finhubAdmin: bool(false) }) });
  await seed('_apps/arcoiris/families/f1', { primaryContact: map({ userId: { stringValue: 'someone-else' } }) });

  const newcomer = client('newcomer');
  const existing = client('existing');
  const owner = client('the-owner');
  const mine = doc(newcomer, 'users', 'newcomer');
  const families = (db) => collection(doc(db, '_apps', 'arcoiris'), 'families');

  await expect('denied', 'newcomer creates own record as rainbowAdmin', () => setDoc(mine, { email: 'x', roles: { rainbowAdmin: true } }));
  await expect('denied', 'newcomer creates own record as owner', () => setDoc(mine, { roles: { owner: true, rainbowAdmin: false } }));
  await expect('denied', 'newcomer creates own record as finhubAdmin', () => setDoc(mine, { roles: { finhubAdmin: true } }));
  await expect('denied', 'newcomer creates own record with a truthy non-boolean role', () => setDoc(mine, { roles: { owner: 'yes' } }));
  await expect('denied', 'newcomer creates own record with a role of 1', () => setDoc(mine, { roles: { rainbowAdmin: 1 } }));
  await expect('denied', 'newcomer creates own record with roles that is not a map', () => setDoc(mine, { roles: 'owner' }));
  await expect('denied', "newcomer creates somebody else's record", () => setDoc(doc(newcomer, 'users', 'somebody'), { roles: {} }));
  await expect('denied', 'newcomer, with no record, lists the families', () => getDocs(families(newcomer)));

  await expect('allowed', 'newcomer creates own record as the app does (every role false)', () =>
    setDoc(mine, { uid: 'newcomer', email: 'newcomer@example.com', name: null, roles: { rainbowAdmin: false, finhubAdmin: false }, createdAt: new Date() }));
  await expect('allowed', 'newcomer reads own record', () => getDoc(mine));
  await expect('denied', 'newcomer then gives themself a role', () => updateDoc(mine, { 'roles.rainbowAdmin': true }));
  await expect('denied', 'newcomer replaces own record with one that has a role', () => setDoc(mine, { roles: { owner: true } }));
  await expect('denied', 'newcomer deletes own record (to create it again)', () => deleteDoc(mine));
  await expect('denied', 'newcomer, still nobody, lists the families', () => getDocs(families(newcomer)));

  await expect('denied', 'someone with a record gives themself a role', () => updateDoc(doc(existing, 'users', 'existing'), { 'roles.rainbowAdmin': true }));
  await expect('allowed', 'a record with no roles at all can be created', () => setDoc(doc(client('plain'), 'users', 'plain'), { email: 'plain@example.com' }));
  await expect('allowed', 'a record with empty roles can be created', () => setDoc(doc(client('empty'), 'users', 'empty'), { roles: {} }));

  await expect('allowed', 'the owner gives someone a role', () => updateDoc(doc(owner, 'users', 'existing'), { 'roles.rainbowAdmin': true }));
  await expect('allowed', 'who then lists the families', () => getDocs(families(existing)));

  console.log(failures ? `\n${failures} FAILED` : '\nAll users self-role checks passed.');
  await Promise.all(dbs.map((d) => terminate(d)));
  process.exit(failures ? 1 : 0);
})();
