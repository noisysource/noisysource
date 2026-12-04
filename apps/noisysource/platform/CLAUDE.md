# App: KidClub platform

> **Context**: see the root `../../../CLAUDE.md`. Read `STATUS.md` in this folder first.

## Purpose
KidClub as a product of Noisy Source's own: one place where parents say what they need
(school transport, study room, a birthday party, a holiday camp) and see which companies can
provide it, each with its price. Every company is a tenant with its own back office. The
operating business that was called KidClub (Noisy Phocus: study room and transport) becomes
one company on it, under the name Arco-íris da Pequenada, with no special treatment.

Not to be confused with `apps/noisyphocus/kidclub`, the live app of that business. Nothing
here reads or writes its data yet.

## Three sides, one app
| Side | Who | Route | Does |
|---|---|---|---|
| Pais | any verified account | `#/`, `#/pedidos` | picks a service, fills the request, compares the options, books, cancels |
| Empresa | the addresses in the company's account | `#/empresa/<id>/<tab>` | bookings (confirm, decline, waiting list), offers and price rules, modules, profile, plan |
| Plataforma | `admin@noisysource.com` | `#/plataforma/<tab>` | companies, plans, add-ons, members, pause, the open/closed switch, the mock companies |

**Demonstration**: "Ver demonstração" on the first page (or `?demo`) runs the same app on data
kept in the browser (`src/lib/localStore.ts`), starting from five mock companies, with all three
sides open. No sign-in, nothing written anywhere. This is how to show it and how to try a change.

**Phones and tablets**: the app is installable (`public/manifest.webmanifest`, `public/sw.js`,
the "Instalar a app" button). One app for parents and providers; the layout is phone-first.
The service worker never caches data. App-store versions are not built.

## Code
- Logic (services, request fields, price rules, modules, plans, matching, the monthly fee, the
  mock companies): `packages/shared/lib/platform.ts`, mirrored to
  `firebase/noisysource/functions/src/platform/platform.ts` (a test fails when they differ).
- The one callable: `platformCreateBooking` (`functions/src/platform/callables.ts`). A booking is
  created there and nowhere else, with the price worked out again on the server.
- Rules: `firebase/noisysource/firestore.rules` (KidClub platform block); test
  `scripts/rules-tests/platform.rules-test.cjs` (`pnpm test:rules:platform`, needs Java).
- App: `src/lib/store.ts` (the interface both stores implement), `firestoreStore.ts`,
  `localStore.ts`; `src/pages/Parent.tsx`, `Company.tsx`, `Admin.tsx`.

## Firestore (noisysource-dev)
- `platform_config/settings`: `{enabled}`. Bookings can't be made while it is off or missing.
- `platform_companies/{id}`: `{name, description, area, color, modules[], status, demo}`: what parents see.
- `platform_accounts/{id}`: `{plan, addOns[], available[], activeChildren, contactEmail, members[]}`:
  the owner writes, the company's members read. `available` = plan modules + add-ons, stored so
  the rules can hold a company's `modules` to it.
- `platform_offers/{id}`: `{companyId, service, title, description, active, pricing, vat, areas[],
  minChildren, maxChildren, spotsLeft}`.
- `platform_bookings/{id}`: the request, the price as quoted, `status`
  (requested, waiting, confirmed, declined, cancelled), the parent's name, phone and email.

## Conventions
- Money is integer cents, VAT included, with a VAT code on every offer (the repo's convention).
- The order parents see is the same for every company: places before waiting lists, priced
  before quotes, cheapest first, then by name. No company is ever ranked by who owns it.
- Text people read is Portuguese (pt-PT); code and comments are English.
- A new service = an entry in `SERVICES` and `MODULES`, a case in `requestUnits`, the rules'
  service list, an icon in `Parent.tsx`. A new module = an entry in `MODULES` and the plans.
- Changing a shape in `platform.ts` means copying it to the mirror and checking the rules block.

## Deploy
NoisySource unit, **dev only** (like FinHub): a PR into `staging` previews on
`noisysource-dev-platform.web.app`. There is no prod site. The rules and the callable do reach
`noisysource-prod` on a merge (they are unit-wide), where the platform stays shut: no
`platform_config/settings`, no companies. `pnpm dev:platform` runs it locally on port 5178.
