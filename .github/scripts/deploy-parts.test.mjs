// Tests for deploy-parts.mjs. Run: node --test .github/scripts/
// The plan job runs these before trusting the script's answer, since a wrong
// answer here means a change silently never reaches dev.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PARTS, UNITS, Repo, planFromFiles, lockfileParts } from './deploy-parts.mjs';

// A tiny monorepo shaped like the real one.
const FIXTURE = {
  'apps/noisyphocus/kidclub/src/App.tsx': "import { Booking } from '@shared/models';\nimport '@/styles.css';",
  'apps/noisyphocus/kidclub/vite.config.ts': "import { createViteConfig } from '../../../vite.config.base';",
  'apps/noisysource/finances/src/App.tsx': [
    'import {',
    '  BankTransaction,',
    "} from '@shared/models/BankTransaction';",
    "import { vat } from '../../../../packages/shared/lib/vat';",
  ].join('\n'),
  'apps/noisysource/domotics/src/App.tsx': "import type { Device } from '@shared/models/Device';",
  'functions/src/index.ts': "import * as admin from 'firebase-admin';",
  'functions/src/party.test.ts': "import { x } from '../../packages/shared/models/partyPricing';",
  'packages/shared/models/index.ts': "export * from './Booking';",
  'packages/shared/models/Booking.ts': "import { money } from '../lib/money';",
  'packages/shared/models/BankTransaction.ts': 'export interface BankTransaction {}',
  'packages/shared/models/Device.ts': 'export interface Device {}',
  'packages/shared/models/partyPricing.ts': 'export const x = 1;',
  'packages/shared/lib/money.ts': 'export const money = 1;',
  'packages/shared/lib/vat.ts': 'export const vat = 1;',
  'packages/shared/lib/unused.ts': 'export const unused = 1;',
  'packages/shared/ProtectedRoute.tsx': "import type { AppUser } from '@shared/dist/models';",
  'packages/shared/tsconfig.json': '{}',
  'vite.config.base.ts': "import { defineConfig } from 'vite';",
};

function repo(overrides = {}) {
  const files = { ...FIXTURE, ...overrides };
  for (const [k, v] of Object.entries(files)) if (v === null) delete files[k];
  return new Repo(Object.keys(files), (f) => files[f]);
}

function deployed(changed, opts = {}) {
  const plan = planFromFiles(changed, { repo: repo(opts.files), lockfile: opts.lockfile });
  if (plan.everything) return 'everything';
  return PARTS.filter((p) => plan.parts.get(p).length).sort();
}

test('docs, scripts and the Pi bridge deploy nothing', () => {
  assert.deepEqual(
    deployed([
      'CLAUDE.md',
      'apps/noisysource/finances/STATUS.md',
      'scripts/seed-finhub.js',
      'apps/noisysource/domotics-bridge/src/index.ts',
      'mcp/firestore/index.js',
    ]),
    [],
  );
});

test('pipeline and workspace config deploy everything', () => {
  for (const f of ['.github/workflows/deploy-dev.yml', '.github/scripts/deploy-parts.mjs', 'package.json',
    'pnpm-workspace.yaml', 'firebase.json', '.firebaserc', 'tsconfig.base.json', 'vite.config.base.ts']) {
    assert.equal(deployed([f]), 'everything', f);
  }
});

test('a file no rule knows about deploys everything', () => {
  assert.equal(deployed(['some-new-root-config.json']), 'everything');
});

test('each owned path deploys only its own part', () => {
  assert.deepEqual(deployed(['apps/noisyphocus/kidclub/src/App.tsx']), ['kidclub']);
  assert.deepEqual(deployed(['apps/noisysource/finances/.env.staging']), ['finances']);
  // Domotics left this unit (2026-11-16): its app deploys nothing here.
  assert.deepEqual(deployed(['apps/noisysource/domotics/public/icon.png']), []);
  assert.deepEqual(deployed(['functions/src/kidclub/billing.ts']), ['functions']);
  assert.deepEqual(deployed(['infra/gcp/terraform/iam.tf']), ['terraform']);
  assert.deepEqual(deployed(['firestore.rules']), ['firestore_rules']);
  assert.deepEqual(deployed(['firestore.indexes.json']), ['firestore_indexes']);
  assert.deepEqual(deployed(['storage.rules']), ['storage_rules']);
});

test('packages/shared deploys only the packages that import the changed file', () => {
  // finances imports BankTransaction directly (multi-line import).
  assert.deepEqual(deployed(['packages/shared/models/BankTransaction.ts']), ['finances']);
  // kidclub reaches Booking through the models barrel, and money through Booking.
  assert.deepEqual(deployed(['packages/shared/models/Booking.ts']), ['kidclub']);
  assert.deepEqual(deployed(['packages/shared/lib/money.ts']), ['kidclub']);
  // relative path into packages/shared counts too
  assert.deepEqual(deployed(['packages/shared/lib/vat.ts']), ['finances']);
  // only domotics imports Device, and it isn't in this unit
  assert.deepEqual(deployed(['packages/shared/models/Device.ts']), []);
  // only a functions *test* imports partyPricing: tests aren't deployed
  assert.deepEqual(deployed(['packages/shared/models/partyPricing.ts']), []);
  // imported by nobody
  assert.deepEqual(deployed(['packages/shared/lib/unused.ts']), []);
});

test('packages/shared changes that imports cannot trace deploy every consumer', () => {
  const all = ['finances', 'functions', 'kidclub'];
  assert.deepEqual(deployed(['packages/shared/tsconfig.json']), all);
  // deleted file: gone from the head tree, so nobody can be seen importing it
  assert.deepEqual(deployed(['packages/shared/lib/gone.ts']), all);
  // an import into packages/shared that doesn't resolve makes that consumer
  // depend on all of it
  assert.deepEqual(
    deployed(['packages/shared/lib/unused.ts'], {
      files: { 'apps/noisysource/finances/src/x.ts': "import { y } from '@shared/lib/does-not-exist';" },
    }),
    ['finances'],
  );
});

test('@shared/dist/<x> resolves to packages/shared/<x>', () => {
  assert.deepEqual(
    deployed(['packages/shared/models/Booking.ts'], {
      files: {
        'apps/noisyphocus/kidclub/src/App.tsx': "import { a } from 'react';",
        'apps/noisysource/finances/src/App.tsx': "import { ProtectedRoute } from '@shared/ProtectedRoute';",
      },
    }),
    ['finances'],
  );
});

// --- pnpm-lock.yaml -------------------------------------------------------

const LOCK = `lockfileVersion: '9.0'

settings:
  autoInstallPeers: true
  excludeLinksFromLockfile: false

importers:

  .:
    dependencies:
      react:
        specifier: ^18.2.0
        version: 18.3.1

  apps/noisysource/domotics:
    dependencies:
      firebase:
        specifier: ^10.14.1
        version: 10.14.1

  apps/noisysource/domotics-bridge:
    dependencies:
      tuyapi:
        specifier: ^7.0.0
        version: 7.7.0

  apps/noisysource/finances:
    dependencies:
      chart.js:
        specifier: ^4.0.0
        version: 4.5.0

packages:

  '@tootallnate/once@2.0.0':
    resolution: {integrity: sha512-aaa}
    engines: {node: '>= 10'}

  chart.js@4.5.0:
    resolution: {integrity: sha512-bbb}

snapshots:

  '@tootallnate/once@2.0.0':
    optional: true

  chart.js@4.5.0:
    dependencies:
      '@kurkle/color': 0.3.4
`;

const withDomoticsDep = LOCK
  .replace(`      firebase:
        specifier: ^10.14.1
        version: 10.14.1
`, `      firebase:
        specifier: ^10.14.1
        version: 10.14.1
      three:
        specifier: 0.170.0
        version: 0.170.0
`)
  .replace(`    resolution: {integrity: sha512-bbb}
`, `    resolution: {integrity: sha512-bbb}

  three@0.170.0:
    resolution: {integrity: sha512-ccc}
`)
  // v9 writes dependency-less snapshot entries inline as "{}"
  .replace(`  '@tootallnate/once@2.0.0':
    optional: true
`, `  '@tootallnate/once@2.0.0':
    optional: true

  three@0.170.0: {}
`);

test('lockfile: a new dependency of one package deploys only that package', () => {
  assert.deepEqual(lockfileParts(LOCK, withDomoticsDep, 'noisysource'), { parts: ['domotics'], importers: ['apps/noisysource/domotics'] });
  assert.deepEqual(
    deployedIn('noisysource', ['pnpm-lock.yaml'], { lockfile: () => lockfileParts(LOCK, withDomoticsDep, 'noisysource') }),
    ['domotics'],
  );
  // ...and nothing in the unit that doesn't deploy that package
  assert.deepEqual(lockfileParts(LOCK, withDomoticsDep).parts, []);
  assert.deepEqual(deployed(['pnpm-lock.yaml'], { lockfile: () => lockfileParts(LOCK, withDomoticsDep) }), []);
});

test('lockfile: the Pi bridge\'s dependencies deploy nothing', () => {
  const bumped = LOCK.replace('version: 7.7.0', 'version: 7.7.1');
  assert.deepEqual(deployed(['pnpm-lock.yaml'], { lockfile: () => lockfileParts(LOCK, bumped) }), []);
});

test('lockfile: anything that could be shared deploys everything', () => {
  const cases = {
    'existing snapshot changed': LOCK.replace("'@kurkle/color': 0.3.4", "'@kurkle/color': 0.3.5"),
    'existing package changed': LOCK.replace('sha512-aaa', 'sha512-zzz'),
    'settings changed': LOCK.replace('autoInstallPeers: true', 'autoInstallPeers: false'),
    'root package changed': LOCK.replace('version: 18.3.1', 'version: 18.3.2'),
    'only packages added, no importer changed': LOCK.replace(`    resolution: {integrity: sha512-bbb}
`, `    resolution: {integrity: sha512-bbb}

  orphan@1.0.0:
    resolution: {integrity: sha512-ddd}
`),
    'unknown workspace package': LOCK.replace('importers:\n', 'importers:\n\n  apps/noisysource/social:\n    dependencies:\n      x:\n        specifier: 1.0.0\n        version: 1.0.0\n'),
  };
  for (const [name, head] of Object.entries(cases)) {
    assert.ok(lockfileParts(LOCK, head).everything, name);
  }
  assert.ok(lockfileParts(null, LOCK).everything, 'lockfile added');
});

// --- deploy units ----------------------------------------------------------
// The second pair of projects (noisysource-dev / noisysource-prod) is its own
// unit: each unit must ignore what only the other one deploys.

const NS_FIXTURE = {
  'firebase/noisysource/functions/src/index.ts': "import { bill } from '@shared/lib/energyBill';",
  'packages/shared/lib/energyBill.ts': 'export const bill = 1;',
};

function deployedIn(unit, changed, opts = {}) {
  const plan = planFromFiles(changed, { repo: repo({ ...NS_FIXTURE, ...opts.files }), lockfile: opts.lockfile, unit });
  if (plan.everything) return 'everything';
  return UNITS[unit].parts.filter((p) => plan.parts.get(p).length).sort();
}

test('units: the NoisySource unit\'s own files deploy nothing in the KidClub unit', () => {
  assert.deepEqual(
    deployedIn('kidclub', [
      'firebase/noisysource/firebase.json',
      'firebase/noisysource/.firebaserc',
      'firebase/noisysource/firestore.rules',
      'firebase/noisysource/functions/src/index.ts',
      'infra/gcp/terraform/noisysource/main.tf',
    ]),
    [],
  );
  // ...and KidClub's Terraform root, the directory around it, still deploys.
  assert.deepEqual(deployedIn('kidclub', ['infra/gcp/terraform/iam.tf']), ['terraform']);
});

test('units: the KidClub unit\'s own files deploy nothing in the NoisySource unit', () => {
  assert.deepEqual(
    deployedIn('noisysource', [
      'firebase.json',
      '.firebaserc',
      'firestore.rules',
      'firestore.indexes.json',
      'storage.rules',
      'functions/src/kidclub/billing.ts',
      'apps/noisyphocus/kidclub/src/App.tsx',
      'apps/noisysource/finances/src/App.tsx',
      'infra/gcp/terraform/iam.tf',
      'infra/gcp/terraform/env/prod.tfvars',
    ]),
    [],
  );
});

test('units: each NoisySource path deploys only its own part there', () => {
  assert.deepEqual(deployedIn('noisysource', ['infra/gcp/terraform/noisysource/main.tf']), ['terraform']);
  assert.deepEqual(deployedIn('noisysource', ['firebase/noisysource/firestore.rules']), ['firestore_rules']);
  assert.deepEqual(deployedIn('noisysource', ['firebase/noisysource/firestore.indexes.json']), ['firestore_indexes']);
  assert.deepEqual(deployedIn('noisysource', ['firebase/noisysource/functions/src/index.ts']), ['functions']);
  assert.deepEqual(deployedIn('noisysource', ['apps/noisysource/domotics/src/App.tsx']), ['domotics']);
  assert.deepEqual(deployedIn('noisysource', ['apps/noisysource/website/src/cosmos.js']), ['website']);
  assert.deepEqual(deployedIn('kidclub', ['apps/noisysource/website/src/cosmos.js']), []);
  assert.equal(deployedIn('noisysource', ['firebase/noisysource/firebase.json']), 'everything');
  assert.equal(deployedIn('noisysource', ['firebase/noisysource/.firebaserc']), 'everything');
  // unknown file inside the unit's folder: safe default
  assert.equal(deployedIn('noisysource', ['firebase/noisysource/storage.rules']), 'everything');
});

test('units: the pipeline, workspace config and unknown files deploy everything in both', () => {
  for (const unit of Object.keys(UNITS)) {
    for (const f of ['.github/workflows/deploy-dev.yml', 'package.json', 'tsconfig.base.json', 'some-new-root-config.json']) {
      assert.equal(deployedIn(unit, [f]), 'everything', `${unit}: ${f}`);
    }
    assert.deepEqual(deployedIn(unit, ['CLAUDE.md', 'apps/noisysource/domotics-bridge/src/index.ts']), [], unit);
  }
});

test('units: packages/shared is traced through each unit\'s own consumers', () => {
  // domotics is in the NoisySource unit only; the bundled NoisySource
  // functions import shared code, /functions doesn't.
  assert.deepEqual(deployedIn('noisysource', ['packages/shared/models/Device.ts']), ['domotics']);
  assert.deepEqual(deployedIn('noisysource', ['packages/shared/lib/energyBill.ts']), ['functions']);
  assert.deepEqual(deployedIn('kidclub', ['packages/shared/lib/energyBill.ts']), []);
  // KidClub's and FinHub's models are nobody's in the NoisySource unit.
  assert.deepEqual(deployedIn('noisysource', ['packages/shared/models/Booking.ts']), []);
  assert.deepEqual(deployedIn('noisysource', ['packages/shared/tsconfig.json']), ['domotics', 'finhub', 'functions', 'platform', 'tasks']);
  assert.deepEqual(deployedIn('noisysource', ['apps/noisysource/tasks/src/App.tsx']), ['tasks']);
  assert.deepEqual(deployedIn('kidclub', ['apps/noisysource/tasks/src/App.tsx']), []);
});

test('units: lockfile importers map to the unit that deploys them', () => {
  assert.deepEqual(lockfileParts(LOCK, withDomoticsDep, 'noisysource').parts, ['domotics']);
  const finances = LOCK.replace('version: 4.5.0\n\npackages', 'version: 4.5.0\n      zod:\n        specifier: 4.0.0\n        version: 4.0.0\n\npackages');
  assert.deepEqual(lockfileParts(LOCK, finances, 'kidclub').parts, ['finances']);
  assert.deepEqual(lockfileParts(LOCK, finances, 'noisysource').parts, []);
  const nsFunctions = LOCK.replace('importers:\n', 'importers:\n\n  firebase/noisysource/functions:\n    dependencies:\n      x:\n        specifier: 1.0.0\n        version: 1.0.0\n');
  assert.deepEqual(lockfileParts(LOCK, nsFunctions, 'noisysource').parts, ['functions']);
  assert.deepEqual(lockfileParts(LOCK, nsFunctions, 'kidclub').parts, []);
  const website = LOCK.replace('importers:\n', 'importers:\n\n  apps/noisysource/website: {}\n');
  assert.deepEqual(lockfileParts(LOCK, website, 'noisysource').parts, ['website']);
  assert.deepEqual(lockfileParts(LOCK, website, 'kidclub').parts, []);
});

test('units: an unknown unit is an error, not an empty plan', () => {
  assert.throws(() => planFromFiles(['x'], { unit: 'nope' }), /unknown unit/);
});

test('units: FinHub (Strata) deploys in the NoisySource unit only', () => {
  assert.deepEqual(deployedIn('noisysource', ['apps/noisysource/finhub/src/App.tsx']), ['finhub']);
  assert.deepEqual(deployedIn('kidclub', ['apps/noisysource/finhub/src/App.tsx']), []);
  // The KidClub platform: its app is its own part; its logic in shared also
  // rebuilds the functions (the mirror) only when the functions' copy changes.
  assert.deepEqual(deployedIn('noisysource', ['apps/noisysource/platform/src/App.tsx']), ['platform']);
  assert.deepEqual(deployedIn('kidclub', ['apps/noisysource/platform/src/App.tsx']), []);
  assert.deepEqual(deployedIn('noisysource', ['packages/shared/lib/platform.ts']), ['platform']);
  assert.deepEqual(deployedIn('kidclub', ['packages/shared/lib/platform.ts']), []);
  // The old FinHub stays the KidClub unit's until it is removed.
  assert.deepEqual(deployedIn('noisysource', ['apps/noisysource/finances/src/App.tsx']), []);
});
