# Firebase project folder: NoisySource

The Firebase config of the NoisySource projects (`noisysource-dev`, `noisysource-prod`), home of Domotics and the Tasks kanban:
rules, indexes and, as they arrive, functions and hosting. Run `firebase` from this folder
and it acts on these projects only; the repo root's `firebase.json` is KidClub's.

Deployed by CI (`.github/workflows/_deploy-env.yml`): a PR into `staging` deploys what it
changes here to `noisysource-dev`; merging it deploys the same to `noisysource-prod`
(`deploy-noisysource-prod.yml`). A merge into `staging` is a release for these projects.

## Hosting
`firebase deploy` only serves folders inside this one, so each hosting target's `public` is
`hosting/<target>` (gitignored). CI copies the app's build there. By hand:

Targets: `domotics` and `website` (noisysource.com; its custom domain is Terraform's,
`custom_domains` in `infra/gcp/terraform/noisysource/env/prod.tfvars`). The website rewrites
`/api/atlas` to the `atlasGate` function, the one public function here (setup and limits:
`apps/noisysource/website/STATUS.md`).

```bash
pnpm --filter domotics build:nsdev
mkdir -p hosting && rm -rf hosting/domotics && cp -R ../../apps/noisysource/domotics/dist hosting/domotics
firebase deploy --only hosting:domotics --project noisysource-dev
```

## Rules tests
Needs Java. From this folder:

```bash
pnpm test:rules:domotics    # from the repo root
pnpm test:rules:platform    # the KidClub platform (platform_*): owner, company members, parents
```

These rules are the only copy of the Domotics rules (the KidClub projects' root file had one
until 2026-11-16). The owner is `admin@noisysource.com` and the bridge
`domotics-bridge@kidclub.pt`, and both addresses must be verified; `domotics-identity` tests
that. Atlas, Renato's assistant, is `atlas@kidclub.pt` (verified): the owner's access to the
house minus bridge admin, with its commands held to the app's shapes; `domotics-atlas` tests that. The emulator here uses port 8089, so it doesn't collide with one on 8080.
