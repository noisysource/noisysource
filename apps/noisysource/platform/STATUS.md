# KidClub platform — status

_Last updated: 2026-11-29, branch `agent/kidclub-platform`._

## 2026-11-29, later: this app is the demonstration, not the product
Renato decided the same day that the real multi-company platform is the existing KidClub app
(`apps/noisyphocus/kidclub`, same PR; its STATUS.md has the plan in four steps). This app stays as
the demonstration to show interested companies, and as the source of the comparison flow, the
feature switches and the plans, to be brought into KidClub in step 4. Don't grow it into a second
product.

Since then: the rules test passes in CI (workflow "Rules tests"). The dev deploy of the NoisySource
functions fails, not because of this app: the deployer can't read `TESLA_CLIENT_SECRET` in
`noisysource-dev`. Until that is fixed `platformCreateBooking` isn't on dev, so a signed-in booking
fails there; the browser demonstration is unaffected.

The dev site is `noisysource-dev-platform` (2026-11-29): the first name, `noisysource-dev-kidclub`, is reserved by
another Firebase project, and Terraform couldn't create it.

## Done (in this branch, not merged)
- First working version of the multi-company platform: the parent flow (service → request →
  options with prices → booking → my bookings), the company back office (bookings, offers with
  four price rules, modules on/off within the plan, profile, plan and monthly fee) and the
  owner's side (companies, plan, add-ons, members, pause, delete, price list, open/closed
  switch, mock companies).
- Demonstration mode in the browser with five mock companies (no sign-in, no backend).
- Installable on phones and tablets (manifest, icons, service worker, install button).
- Backend: `platformCreateBooking`, the `platform_*` rules, hosting target `platform`
  (dev site `noisysource-dev-platform`), dev pipeline and `deploy-parts.mjs`.

## Checked, and not
- 2026-11-29, first push: the dev deploy failed twice, both fixed in the next commit: the rules didn't compile (`d.service`: `service` is a keyword of the rules language, now `d['service']`), and a `deploy-parts` test asserted something untrue about `packages/shared/lib/platform.ts`.
- Checked: the logic tests (`pnpm --filter functions-noisysource test`), the build, the pipeline
  tests, and the whole demonstration walked in Chrome at phone and tablet size (book as a parent,
  confirm as the company, see it on the plan's fee and on the owner's side; no console errors;
  no horizontal scroll at 390 px).
- `pnpm test:rules:platform` passes in CI (it couldn't be run where the rules were written).
- **Not tried: the Firestore side of the app** (`firestoreStore.ts`, sign-in, the callable). It
  type-checks; nobody has clicked through it signed in.

## Before the dev preview works signed in (Renato)
1. `pnpm test:rules:platform` (needs Java).
2. After the PR's Terraform created the site, authorize `noisysource-dev-platform.web.app` in
   Firebase Auth (Console → Authentication → Settings → Authorized domains). The demonstration
   works without this.
3. Sign in as `admin@noisysource.com`, open Plataforma → Abertura e demonstração, create the
   mock companies and open the platform. To try a company's side as someone else, add their
   Google address under "Plano e acesso".

## Next step
Show the demonstration to the interested companies and bring back: which services each
offers, how they price them today (the open question for transport), how they collect payments
and invoice, how many children. Then: Arco-íris da Pequenada as the first real company.

## Open questions (Renato's decisions)
- **Its own Google Cloud project before any real customer.** Today it lives in `noisysource-dev`,
  next to the house and the finances, which is fine for mock companies. Parents' and other
  companies' data should not share a project (one Auth user pool, one database) with those. A
  `kidclub-platform-{dev,prod}` pair needs creating by hand (billing, Terraform). Not reversible
  cheaply once real data exists, so decide before the first real company.
- Who collects the parents' money. Built so far: nobody (a booking is a request the company
  confirms). Recommended: each company with its own payment provider account.
- The price list (`PLANS`, `MODULES`, `EXTRA_CHILD_CENTS`, `BOOKING_FEE_CENTS`) is a proposal,
  shown as "sem IVA". The booking fee of 1,00 € is a placeholder.
- Zones are a fixed list around Coimbra (`AREAS`). Fine for the first companies.
- Places (`spotsLeft`) are edited by hand; confirming a booking doesn't take one.
- Nothing notifies anyone (the notifications module is "Em breve"): a company sees a new
  request when it opens the back office.
- App-store apps: the installable web app covers phones and tablets now. Store versions would
  wrap this same app and need Apple and Google developer accounts.

## In flight / risky
- Merging this PR into `staging` deploys the rules and functions to `noisysource-prod` (and,
  because `firebase/noisysource/firebase.json` changed, every part of that unit). The platform
  itself stays shut there.
