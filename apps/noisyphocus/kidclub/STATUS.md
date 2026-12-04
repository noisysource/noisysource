# STATUS — KidClub

> Read this first when you start a session on this app. Update it before you sign off, even mid-task — this is Renato's re-entry point after a context switch, not a changelog.

**Last updated:** 2026-11-24 (the section just below: schedule edits and club closures, PR #175). The rest is as of 2026-11-18 (promotion note), 2026-11-17 (camp sections) and 2026-11-11 (everything else); those sections were not re-checked.


## Closures and schedule edits: Renato's answers (2026-11-29, PR #175)
1. The schedule-edit rule (elapsed days of open repriced months follow the new pattern; added days attended; date-only changes not) is **confirmed**.
2. Closure credit (typed %, blank = real-days share; a subscription starting inside the closure gets the full %; 25 Dec credited when blank): **confirmed**.
3. A closed, paid month with no later open bill of the subscription: **no refund or credit note**, but **kept as a note on the subscription** (`unappliedCredits`, written by every billing recompute; shown on the card in Admin → Subscrições as "Por aplicar").
4. Removing a closure after a credited month was paid charges it back on the next bill: **keep**.
5. A parent's absence inside a closure becomes a closure day, and returns if the closure is removed: **ok**.
6. Saving a closure **does not notify families**.

## 📅 2026-11-24: day records follow a schedule edit + club-wide closures — PR #175 → `staging`, OPEN, not merged, not in prod

Branch `agent/kidclub-closures`, worktree `.claude/worktrees/kidclub-closures`. Two changes Renato decided on
2026-11-24, in one PR. The PR body has the click-through test steps. **Nothing was clicked through and nothing ran
against a real Firestore**; functions tests (572) and typecheck pass, the app builds.

### 1. Elapsed days follow a schedule edit
**Problem (prod, 2026-11-24).** A transport subscription went from 8 trips a week to 5. The pending November and
December bills were repriced, but day records were only regenerated from today on, so 2-23 Nov kept two EXPECTED
trips on Mon/Tue/Thu. Those 10 records were voided by hand in prod that day.
**Rule now** (`planRegeneration` part 2, `functions/src/kidclub/reservationEvents.ts`; which months:
`repricedMonths.ts`). When `days` / `schedule` / `weekPattern` of an existing subscription changes, the elapsed days
also follow the new pattern in every month whose bill is repriced: the current month unless its bill is
processing/paid/invoiced/failed/admin-cancelled, and an earlier month whose bill is still open and that the recompute
would rewrite. There: stale records → `VOIDED`; days the pattern adds → created as attended; records that already
agree are not written (a recorded absence on a kept day stays). Closed months keep their records. It does not apply to
a creation, approval, reactivation, or a start/end date change alone.
- **Transport trips are matched by trip, not by leg index** (`buildLegIndexMap`): removing trips shifts the indexes
  in the event ids, and a recorded absence on a trip that stays is moved to the trip's new id. This applies from today
  on as well (before, such an absence was lost on any edit that shifted indexes).
- Transport events now carry `scheduleKey` (a fingerprint of the schedule they were generated from), so a trigger run
  delivered twice doesn't apply the index mapping twice. Older events have none; that's handled.
- Fixes the item "Changing days inside the start month … can over-credit that month" under "Still open (from A)" below.
- **Not retroactive.** Other subscriptions edited before this ships may have elapsed records that disagree with an
  open bill. A read-only prod scan would find them; not done (no prod access in that session).

### 2. Club-wide closures, credited
- **Stored** in `_apps/arcoiris/config/closures`: `{ closures: [{ id, from, to, label }] }` (dates inclusive), written
  only by the callable `setClubClosures` (`functions/src/kidclub/closures.ts`; rules in `closureLogic.ts`).
- **Admin UI:** Admin → Calendário, box "Encerramentos do KidClub" (`components/admin/ClosuresPanel.tsx`). Add, edit,
  remove. Each save applies at once and reports what changed.
- **A closed day** is a reservation event with `status: CANCELLED`, `changedByRole: system`, `reason: "club closed"`
  (plus `closureSyncId`, and `preClosure` when a parent's absence was there before). Saving closes every event inside
  a closure, reopens events of a removed/shortened closure, then recomputes each affected family's bills once (4 at a
  time). `onReservationEventBillingSync` skips writes whose `closureSyncId` changed. New and edited subscriptions get
  closed days from the generators.
- **Credit** (Renato's second decision, 2026-11-24: "the admin types the percentage"; `closureCredit` in
  `closureLogic.ts`, used by `reconcileService` step 4 and by the carry-over). Per line, per month, on the price after
  discounts: a closure with `percent` credits that percentage to every subscription with at least one scheduled
  day/trip inside it, whatever its days (16-31 Dec at 50 = half of December); with no percentage it credits closed
  days ÷ the subscription's real scheduled days that calendar month (Mon-Fri over 16-31 Dec 2026 = 12/23; the notional
  20-day month is NOT used for closures, only for ordinary absences). Nothing inside the closure → nothing. No
  3-absence minimum, not counted in `absenceCount`. Several closures in a month add up; closure + absence credits are
  capped at the month. On the line: `closureCount`, `closureDates`, `closureCreditAmount`, `closureLabel`,
  `closureParts[{label, from, to, count, percent?, amount}]` (only when the month has closed days). Shown as
  "KidClub encerrado (label), 16–31 Dez, N dias, 50%: −€X" in Faturação, Pagamentos and the notice email.
- **Refused when saving:** a percentage on a closure that crosses two months (one closure per month instead), and
  overlapping closures. **A change of percentage or label alone** changes no event but recomputes each family with a
  day in that closure once.
- **Start/end inside the month:** days outside the contract stay "not enrolled" absences (ordinary credit) and count
  in the month's real days; with a percentage the subscription gets it in full if one in-contract day is inside.
- **Month already paid/invoiced/processing:** the bill is not touched. `absenceCarryOver.ts` now carries what the
  bill would have shown (same rule) onto the next open bill of the same subscription ("Crédito de Dezembro 2026 (KidClub encerrado)").
  Before this it only carried when the month had ≥3 cancelled days.
- **Nobody can change a closed day** (`setReservationEventStatus` refuses both directions, for staff too).
- No rule or index change. Camps, parties, one-off events and enrollment fees are unaffected. The transport board is a
  weekly plan and doesn't show closures; the admin calendar shows closed days as cancelled.

**The real case (KidClub closed 16-31 Dec 2026, 50%) is NOT entered anywhere.** After this is in prod, Renato adds it
in Admin → Calendário with 50 in "Crédito (% do mês)". On dev, saving a closure rewrites dev's December events and bills for every family (undone by
removing the closure).

### Next step
Renato tests on dev with the steps in PR #175, answers the questions below, merges #175 into `staging`, then
promotes `staging` → `main`. Then enters the December closure in prod and checks a few December bills. Remove the
worktree after the merge.

### Open questions for Renato (also in the PR)
1. Confirm rule 1 as written, especially: an added day creates its elapsed records as attended; date-only changes are
   left out.
2. Closure credit is decided (see above). Left to confirm: a subscription that starts inside the closure gets the full
   percentage; with a blank percentage, 25 Dec (a public holiday otherwise billed like any day) counts as a closed day.
3. A closed month already paid with no later open bill of that subscription (it ended or was cancelled): the credit is
   left unapplied and logged (`[billing] … has no open bill`). No refund flow was built. Wanted?
4. Removing a closure after a credited month was paid charges it back on the next bill ("Acerto de faltas"). Keep?
5. A parent's absence already recorded inside a closure becomes a closure day (full credit). OK?
6. Saving a closure sends no email, and a notice already sent shows the old amount. Notify families?
7. Root `CLAUDE.md` Cross-App Data Contracts was not edited. Suggested entry: billing lines may carry `closureCount` /
   `closureDates` / `closureCreditAmount` / `closureLabel` (already in `amount`) and `carriedAbsenceCredits[].closure`.

### Risky / worth knowing
- `setClubClosures` is a new callable: don't add it to `local.callable_functions` in Terraform in the same PR.
- The closure sync was not timed on real data (540 s limit; prod has some tens of families). If it is cut short,
  saving the same list again finishes it; families whose recompute failed are listed in the result, and "Recalcular"
  (Gestão de Dados) fixes their bills.
- Voiding records in rule 1 still fires one billing recompute per voided record, as future voids always did.
- Three older parent pages (subscription detail ×2, child page) show a closed day as cancelled with a "Restaurar"
  button that is refused with an explanation. Only the family calendar and the admin day editor show "Encerrado".

## 🎨 2026-12-02: the KidClub look (calm blue), first pass — same PR #211, on dev, NOT merged

Renato chose the look from mockups (canvas "KidClub UI: first direction", https://claude.ai/artifact/YEpzpZayyKoqb1EuxhtaQH):
calm blue, tinted surfaces instead of white, round corners, Fredoka headings and Nunito text, warm wording. Decided:
**one KidClub look for every company until a company designs its own** (per-company look: not built).

- **How it reaches the whole app:** `tailwind.config.ts` re-points Tailwind's stock colours instead of touching ~2,700
  classes: `blue`, `pink` and `indigo` are the KidClub blue, `gray` is a blue-grey, `purple` a quiet lavender, `bg-white`
  is the card tint (`#F7FAFD`), corners are rounder. Red, green, amber, yellow keep their meaning. So **`pink-*` no longer
  gives pink anywhere**. New code uses the named colours (`kc-blue`, `kc-deep`, `kc-ground`, `kc-card`, `kc-line`…) and
  the blocks in `src/index.css` (`kc-card`, `kc-btn`, `kc-btn-quiet`, `kc-input`, `kc-tile`, `kc-badge-*`, `kc-switch`, `kc-mark`).
- **Fonts are served by the app** (`@fontsource/fredoka`, `@fontsource/nunito`, imported in `main.tsx`), not from Google.
- **Redone by hand:** the header (blue band), the admin sidebar (deep blue, plain group names: Inscrições, Festas,
  Campos e eventos, Configuração, Dia a dia, Equipa, Definições), the parent menu plus a **bottom tab bar on phones**
  (Início, Crianças, Pagamentos, Conta; the rest stays in the menu button), the parent home, `/explorar` (pastel service
  tiles, "Mais em conta" on the cheapest when it's strictly cheaper than the next), `/plataforma`, Funcionalidades (switches).
- **Everything else** only got the new colours, fonts and corners: layouts and wording are the old ones (enrolment,
  payments, child page, calendar, every other admin page, the public landing/party/event pages, the emails).
- **Checked:** by screenshot against invented data on a local build (landing, login, `/explorar` both steps, parent home
  and menu at phone size, Funcionalidades, `/plataforma`, Famílias e inscrições, Hoje, payments, both enrolment forms,
  children list and child page). **Not checked on dev signed in.**
  All app tests pass; the 10 type errors are the ones already on `staging`.
- **Second pass, same day (Renato: "go ahead"):**
  - **Admin home, "Hoje"** (`/admin`, `pages/admin/AdminHomePage.tsx`; `/admin` used to redirect to Famílias e inscrições).
    Greeting, families waiting for an answer (oldest first), what's still owed on this month's bills and how many bills
    are overdue, children with an active transport / study room subscription, which services are on. It reads what the
    families page reads (`useAdminData`) and changes nothing: answering is still done in Famílias e inscrições.
    The numbers are in `pages/admin/home/summary.ts`, with tests. Not built from the mockup: "today's" headcounts
    (they're active subscriptions, not who rides today) and confirm/refuse buttons on the home.
  - **Payments** (parent): what's owed first, in a blue band; months as cards; one blue pay button.
  - **Enrolment** (transport and study room): service tile in the title, and the week grid no longer sits beside the
    day settings on a phone (it was squeezed until Friday fell off the card; `WeekSchedulePicker` stacks below `md`).
  - **Children list and child page:** cards with the child's initial; the child page was half in English
    ("Basic Information", "Monthly Cost", status "active") and is now in Portuguese; its "Quick Actions" lost two links
    that led nowhere (`/client/family/schedule`, `/client/children/:id/subscriptions`).
- **Third pass, same day (Renato: "finish the whole implementation without merge so I can test end to end"):**
  every remaining screen is in the look. Done mechanically across ~60 files (pill buttons, 22px cards without shadows,
  sentence-case labels instead of small capitals, dark and bright-green buttons to the KidClub blues; green stays for
  "paid/approve", red for delete), then by hand where it showed:
  - **The admin works on a phone:** the sidebar is a drawer opened from the header below `md` (`AdminLayout`).
    The wide tables (billing, transport board, planner) still scroll sideways.
  - Pages no longer add their own padding on top of the layout's; billing totals stack on a phone.
  - **English left in the app is gone:** staff pages (Editar colaborador, Novo utilizador, "Entrar como"), the admin
    calendar's month and weekday, a few alerts. `Sidebar`: "Email Center" is "Emails".
  - Parent "As minhas inscrições": same cards as the children page.
- **Not done, on purpose:** step 3 (each company's own invoicing, payment and email accounts) needs real accounts from
  a company; the emails families receive keep their old design; the platform demo app (`apps/noisysource/platform`) is
  untouched and still not on dev (Tesla secret in `noisysource-dev`).
- **Next:** Renato tests end to end on dev (test plan: the 2026-11-30 section below, with `/admin` now opening Hoje).
  Nothing is merged.

## 🧪 2026-12-01: Renato tested it. Works; the UI doesn't; more test data

His verdict after the morning test plan below: "functionality wise looks good, the UI is really bad". Two things done
the same evening, and one opened:
- **`/explorar` is the platform's page, not a company's.** It read as being "inside" the company the tab was on
  (Vitamina Natureza, his test company). Now: a KidClub header, no test-company bar, no "onde está agora", and it opens
  even if the tab's company can't be. `/explorar` and `/plataforma` are the platform's own pages
  (`PLATFORM_PATHS`, `packages/shared/lib/tenant.ts`); the amber bar is `TenantBanner`, drawn inside the router.
- **Sample companies.** `/plataforma` → "Criar empresas de exemplo": eight invented companies
  (`src/pages/platform/sampleCompanies.ts`): Girassol Kids (every service), Colmeia dos Miúdos (three, transport in its
  plan but off), Rota Júnior and Trilho Seguro (transport only; the second with no price published), Pequenos Sábios
  (study room only), Festa na Lua (parties, events), Aventura Verde (camps, events), Mundo dos Pequenos (study room,
  transport). Each with its own prices on top of a copy of Arco-Íris's settings. Existing companies are never touched.
  Test companies can be deleted there (settings and the company; what families created in one stays, out of reach).
- **The UI:** see 2026-12-02 above. Still to decide: whether parents get a platform home that isn't a company's landing page.
  Related and undecided: a parent's profile and children kept once at platform level, not copied company to company.
- Not checked signed in: the sample companies button and the new `/explorar` header (tests cover the data and prices).

## ☀️ 2026-11-30 (night): features per company, and the page to compare companies — same PR #211, on dev, NOT merged

Built overnight on Renato's "build what's missing, we test the full app in the morning". Reading taken: steps 2 and 4 of
the plan below (feature control; the parent's compare-and-choose flow), inside this app. **Not built: step 3**, each
company's own Vendus, EasyPay and email accounts. That needs real accounts from a company; until then another company
is paid by bank transfer, issues no invoices here and sends no emails, and its screens say so instead of failing.

**Morning test plan (dev, `kidclub-dev-arcoiris.web.app`; hard refresh first)**
1. **Arco-Íris, nothing changed.** `/admin`: every menu entry as before, plus "🧩 Funcionalidades" under Admin. As a
   parent: children, enrol, Pagamentos with MB WAY as before.
2. **Give the test company its features.** `/plataforma` → the company you made last night shows "0 de 11" (it was made
   before features existed) → open "Funcionalidades permitidas" → press **Pro** → Guardar. It gets everything except
   online payments, invoicing and email (greyed: "precisa de contas próprias").
3. **Company switches things off.** Open that company → `/admin/funcionalidades` → switch **Festas** off. The Festas
   menu disappears in admin and for parents, `/festas` says the company doesn't have it, the landing page drops the card.
   Switch it back on.
4. **Platform takes something away.** `/plataforma` → untick Transporte for the test company → Guardar. In the company:
   no "+ Transporte", no Transportes menu; in its Funcionalidades it shows as not included. Tick it back.
5. **Compare companies.** As a parent in Arco-Íris: menu **🔎 Comparar empresas** (`/explorar`) → Transporte → 1 child,
   5 days, ida e volta → both companies with a monthly price (same number at first: the test company started with a
   copy of Arco-Íris's prices). Change the test company's price per trip in its admin (Transportes → config) and look
   again: the order follows the price.
6. **Continue in the other company.** Press "Continuar em <test company>" → its profile page offers **"Usar os mesmos
   dados"** → save → "As minhas crianças" offers to **add the children you have in Arco-Íris** → "+ Transporte" → submit.
   In the test company's `/admin`, the request is there; in Arco-Íris's, it is not.
7. **A company without online payments.** In the test company, a bill (Cobranças) shows the parent bank transfer only,
   no MB WAY; "marcar como pago" in admin records the payment and reports no invoice error.

**What was built**
- **Features** (`packages/shared/lib/features.ts`, copied to `functions/src/kidclub/features.ts`): 11 of them: the
  services (transport, study room, parties, camps, events) and back office (online payments, invoicing, email,
  discounts, financial summary, staff). On each company's public document `tenants/{id}`: `allowed` (the platform's to
  give, `/plataforma`, with Starter / Growth / Pro shortcuts) and `enabled` (the company's to switch,
  `/admin/funcionalidades`). ON = in both. **Arco-Íris has every feature unless a `tenants/arcoiris` document says
  otherwise**, and failing to read that document takes nothing away.
- **Enforced in three places.** App: routes (`FeatureRoute`), admin and parent menus, enrol buttons, landing cards,
  Pagamentos. Functions (`assertFeature`): camp sign-up, party request, event registration, MB WAY / Multibanco / card,
  invoice retry; invoicing and the Vendus client sync are skipped quietly, emails are set aside (`status: "skipped"`).
  Rules (`tenantFeatureOn`): a family can't create a study room, transport or party request for a service that is off;
  staff still can. Only the owner changes `allowed`; a company's staff change `enabled` only, within `allowed`.
- Switching a service off stops new sign-ups and hides it; what families already have (subscriptions, bookings, bills)
  stays reachable.
- **`/explorar`** (any signed-in parent): pick a service, say how many children and days, see every active company that
  has it on with its monthly price from that company's own settings (`src/lib/compare.ts`, the enrolment pages'
  formulas, before discounts). Parties show "desde … + IVA"; camps and events link to the company. Same order for every
  company: priced first, cheapest first, then by name.
- **Reusing your details** (`src/lib/importFromCompany.ts`): arriving from another company (`&de=<id>`), a parent can
  copy their own profile and children. Each company keeps its own copy; nothing links them afterwards.

**Checked.** Functions: 613 tests (17 on features). App: 62 tests (9 on prices), build, no new type errors. Rules: all ten
suites in CI; `kidclub-tenants` now has 78 checks (26 on features). In a browser with the network cut: Arco-Íris's
public pages open with everything on. Dev deploy: see the PR's checks.
**Not checked: anything signed in.** `/explorar`, the two admin pages and the copy of profile and children were never run
against Firestore. Expect small things in the morning; the test plan above is the first real run.

**Known gaps**
- A company made before tonight has no features until step 2 above.
- `/explorar` prices ignore discounts and the every-other-week pattern; camps and events have no price there.
- The cross-links between the two enrol pages ("também quer transporte?") aren't hidden when the other service is off;
  they land on the "not available" page.
- Closures and the calendar aren't features (always on). Email texts and the landing description are still Arco-Íris's.
- Turning `online_payments` off for Arco-Íris hides MB WAY for its families at once: don't, unless you mean it.

## 🏢 2026-11-29: KidClub serves several companies (step 1 of 4) — PR #211, branch `agent/kidclub-platform`, on dev, NOT merged

**The decision (Renato, 2026-11-29):** KidClub becomes the platform, owned by Noisy Source; the business that was called
KidClub is its first client, as Arco-Íris da Pequenada. Other kids' companies become clients of the same app. So this
app, not a new one, becomes multi-company. `apps/noisysource/platform` (same PR) is the demonstration for pitching, and
the source of the "compare the companies" flow to bring here later.

**What step 1 did.** A company ("tenant") has an id; its data is `_apps/{tenantId}/...`. Arco-Íris stays `_apps/arcoiris`
and nothing moved. Nothing should look or behave differently for Arco-Íris.
- **App:** the company comes from the address, `?empresa=<id>`, remembered per tab (`src/lib/tenant.ts`); absent =
  Arco-Íris. `lib/db.ts`, `lib/callable.ts` (adds `tenantId` to every call) and the payment-proof upload follow it. Name,
  email, address, NIF and legal entity come from `useBrand()` (`src/contexts/TenantContext.tsx`): Arco-Íris's are built
  in (`ARCOIRIS_BRAND`, `packages/shared/lib/tenant.ts`), another company's are its `tenants/{id}` document. Done on:
  header, landing, terms, privacy, public event and party pages, admin sidebar, family dashboard, profile setup,
  subscriptions, event sign-up. `/admin` is for the current company's staff (`TenantAdminRoute`).
- **Owner's page `/plataforma`** (roles.owner; link at the top of the admin sidebar): create a test company (copies
  Arco-Íris's `config/*` as a start), open it, make someone its admin by email, switch it off.
- **Functions:** `functions/src/kidclub/tenant.ts`. The company travels with the work (AsyncLocalStorage): callables read
  `tenantId` from the data, triggers from the path (`_apps/{tenantId}/...`), scheduled jobs run once per company
  (Arco-Íris first; another company's failure is logged, never stops the rest). `appCol()` follows it, so the business
  code is unchanged. Staff: `isStaff` (owner; Arco-Íris `roles.rainbowAdmin`; others `users/{uid}.tenants[id] == 'admin'`).
- **No other company can reach Vendus, EasyPay or Gmail** (`functions/src/externalGuard.ts`): those accounts are
  Arco-Íris's. A test company's bills are created; paying, invoicing and emails fail with a clear error. That is step 3.
- **Rules:** `firestore.rules` has one block for every company; every rule starts with `isTenant(tenantId)` (Arco-Íris, or
  a `tenants/{id}` document), and `isRainbowAdmin()` became `isTenantAdmin(tenantId)`. `storage.rules` likewise.
- **A hole closed on the way (it is in prod today, see "Risky" below):** a person's own `users/{uid}` record could be
  created with any content, roles included.

**Checked.** Functions: 484 tests pass (23 new in `tenant.test.ts`, the rest untouched). App: tests, build, no new type
errors (the 10 on `staging` are still there). In a browser, with the network cut: Arco-Íris's landing, terms and privacy
read as before; `?empresa=<other>` never shows Arco-Íris's name or contacts. **Rules: every rules test passes in CI**
(new workflow `.github/workflows/rules-tests.yml`, runs on any PR that touches rules): the four KidClub suites as they
were, plus `kidclub-tenants` (52 checks: one company's staff are nobody in another, nothing under an id that isn't a
company, nobody makes themself staff).

**Not checked (needs Renato, signed in, on dev):** anything against real Firestore. Suggested: (1) Arco-Íris on dev works
as before: sign in as a parent, open a subscription, open /admin; (2) `/plataforma` → create "Girassol Kids" → Abrir →
the amber "Empresa de teste" bar shows, sign up as a parent, enrol a child; (3) back in Arco-Íris's /admin, that family
is not there; (4) in Girassol's /admin, Arco-Íris's families are not there.

**Known limits of step 1**
- A magic-link sign-in opens a new tab, which is Arco-Íris's. To test another company, sign in with Google.
- Emails written to another company's outbox still say Arco-Íris in their text (they aren't sent).
- The landing page's description, photos and logo fallback, the party and camp wording, and `impersonateUser` are still
  Arco-Íris's. `studyroom_documents/` in Storage is not per company.
- FinHub reads `_apps/arcoiris/billing` as before; it knows nothing of other companies.
- Terms and privacy: three sentences were reworded so a company's name fits ("pela equipa de …"); section 8 still says
  the platform's content belongs to Noisy Phocus, Lda. Decide what it should say now that Noisy Source owns the platform.

**A page that says "Página não encontrada" right after a deploy** (2026-11-29, `/plataforma`): the browser was still
running the previous build. The page (`index.html`) was cached for an hour; a hard refresh fixes it. Since this branch,
`firebase.json` serves KidClub's page and its routes with `Cache-Control: no-cache` (the files under `/assets/` have a
hash in their name and stay cached), which is the fix the 2026-11-18 note below asked for. Not yet confirmed in a browser.

**Keeping this branch alive.** Dev is a patchwork: when another KidClub PR deploys or merges, dev shows that one and
`/plataforma` answers "page not found" (first seen 2026-11-29, after #175 merged). Put this branch back with: merge
`origin/staging` in, push. New KidClub functions arriving from `staging` are written for one company; the test
"no KidClub function assumes one company" (`functions/src/kidclub/tenant.test.ts`) fails until they use the `onTenant*`
wrappers and `isStaff` (done for `setClubClosures`, #175).

**Next steps (as of 2026-11-30):** steps 2 and 4 are built (section above). Left: 3. Vendus, EasyPay and email per
company (needs a company's real accounts; design first: where each company's credentials live); real people trying
test companies; what a company pays the platform (the plans are only shortcuts for ticking features today).

**Risky / needs a decision**
- **The users rule hole is fixed in prod** by hotfix #215 (merged 2026-11-29 23:13; this branch has the same rule plus "no
  self-given company"). Still to do: look in prod `users` for anyone with a role who shouldn't have one.
- Triggers changed path (`_apps/arcoiris/x/{id}` → `_apps/{tenantId}/x/{id}`). Watch the first prod deploy of this: every
  KidClub trigger is updated in place.
- The dev deploy of the NoisySource functions fails on this PR for a reason that isn't this PR's: the deployer can't
  read `TESLA_CLIENT_SECRET` in `noisysource-dev`.

## 🔒 2026-11-29: hotfix `hotfix/users-self-role` — a person's own user record can't carry a role

`users/{userId}` `allow create` only checked that the id was the caller's own, so a brand-new account could create its
record with `roles.rainbowAdmin: true` (or `owner`) and read every family. Now every role in a self-created record must
be exactly `false` (what `packages/shared/firebase/auth.ts` writes). Test: `scripts/rules-tests/users-self-role.rules-test.cjs`
(`pnpm test:rules:users`), run in CI by the new workflow `.github/workflows/rules-tests.yml` together with the existing
rules suites. **After it is in prod, look at prod `users` for anyone with a role who shouldn't have one** (compare with
the people you gave roles to): the rule stops new records, it doesn't undo one made before.

## 🚀 2026-11-18: camps (#158, #162) and the timesheets removal (#161) are in prod (promotion #159). `main` = `staging`

#161 and #162 merged into `staging`, then #159 promoted `staging` → `main`: prod deploy green before the merge and
again after it (Rules + indexes, Functions, KidClub and FinHub hosting; `sync-staging` green). The promotion also
carried the repo restructure (Domotics out of the KidClub unit). Checked after the deploy: `kidclub.pt` answers, and
prod lists `createCampSubscription`, `getCampAvailability`, `onCampDepositPaid`, `confirmCampSubscription`,
`cancelCampSubscription`, `createCampBalanceBillings`. **Not checked in prod:** a real sign-up or deposit payment
(nobody signed in there); Renato tested the flows on dev. Worktrees for the three PRs are removed.

- **Dev has a test camp:** "Campo de Natal 2026", 21–31 Dec, €25/day, capacity 3, 25 Dec inactive (placeholder values).
  **Prod already has its camps** ("Atividades Natal", 21–23 Dec; "Atividades Fim de Ano", 28–30 Dec), created by
  Renato before this change; their days and any sign-ups were not checked against the new rules.
- **Stale page after a deploy** (seen 2026-11-18, `/admin` blank until a hard refresh): `index.html` is cached for an
  hour and a request for the previous bundle gets `index.html` back. Fix if it recurs: `Cache-Control: no-cache` on
  `index.html` in `firebase.json`.
- **Open:** the first run of the 09:00 job with the new reminder/waiting-list step hasn't been looked at;
  `onCampSubscriptionCreated` emails the admin once per sign-up document, so a mixed sign-up (week + days + waiting
  list) sends up to three admin emails.

## ⛺ 2026-11-17: camp seats, waiting list and deposit reminders — #162, in prod since 2026-11-18 (#159)

Branch `agent/kidclub-camp-waitlist` (worktree `.claude/worktrees/kidclub-camp-waitlist`), built **on top of #158**
(its commits are in #162 until #158 merges). The rules are Renato's (2026-11-17) and live, with tests, in
`functions/src/kidclub/campLogic.ts`; the Firestore side is `functions/src/kidclub/camp.ts`.

**The rules**
1. **A seat is reserved by paying the deposit, and payment always confirms** (`onCampDepositPaid`, a trigger on billing
   updates; exits at once unless `type === "camp_deposit"`). If the day had filled meanwhile, the sign-up is confirmed
   anyway and shows "acima da lotação" in the admin list.
2. **Sign-ups are single days or whole weeks** (the "Completo" option is gone from the form). A week must include
   every open day of the camp in that week; the function refuses anything else.
3. **Single day with a free seat** → `pending` ("Sinal por pagar"): seat held 7 days (`holdExpiresAt`), `camp_deposit`
   bill due the same day, email. **Unpaid:** reminder emails on day 3 and day 5; after day 7 → waiting list, seat
   freed, bill cancelled, email.
4. **A whole week takes precedence over unpaid single days.** It takes the held seat of the newest unpaid single-day
   sign-up for that day; that family's day goes to the waiting list (`waitlistReason: "bumped"`), its deposit bill is
   reduced or cancelled, and it gets an email. Only paid seats, other weeks' holds, and a hold with a payment in
   flight stop a week.
5. **A week with a day taken that way is booked day by day instead:** the days with a free seat as a single-day
   sign-up (no precedence), the rest on the waiting list. Each week of a multi-week request is decided on its own, so
   one form can produce up to three sign-ups (week, single days, waiting list) and two deposit bills.
6. **Waiting list = first to pay.** A single day with no free seat, **or with people already waiting for it**, goes
   to the waiting list (so a newcomer can't hold a seat ahead of those waiting). Whenever every day of a waiting
   sign-up has a free seat, it gets a deposit bill and a "Há vaga" email (`offerOpen: true`); everyone waiting is
   offered at once and the first to pay is confirmed. When the day fills again the others' bills are cancelled and
   they get a "Vaga já ocupada" email. This is `syncWaitlistOffers`, run after every sign-up, payment, cancellation
   and manual confirmation, and daily.
7. Reminders, the day-7 step and the daily offer sync run inside the existing 09:00 job `createCampBalanceBillings`
   (no new Cloud Scheduler job), so "day 7" means the first 09:00 run after the hold ends.

**Also in #162:** parents see places left through `getCampAvailability`; a child can't be signed up twice for a day;
a closed camp refuses sign-ups; `firestore.rules`: parents can no longer create `campSubscriptions` directly; admin
**Confirmar** now also works on a waitlisted sign-up (payment made outside the app); the old `/admin/camp` page,
`CampAdmin.tsx` and `campService.ts` are deleted. There is no "Dar vaga" button (an earlier draft of #162 had one).

**Existing sign-ups:** `pending` ones created before this have no `holdExpiresAt`: they hold no seat (as before), get
no reminders and are never moved to the waiting list. Confirm or cancel them by hand.

**Checked:** functions typecheck; `campLogic.test.ts` passes (20 tests, run in a scratch copy); no type errors in the
changed app files. **Not checked:** the app build (CI does it); nothing was clicked through; the Firestore side
(`camp.ts`) has no tests. **To test on dev** (camp with a 5-day week, capacity 1): (a) family A signs up for one day,
family B for the whole week → B holds the week, A's day is on the waiting list with an email; (b) mark a deposit
paid in Faturação → Confirmada; (c) with a paid day, a week sign-up becomes 4 single days + 1 waiting; (d) cancel a
confirmed sign-up → those waiting get "Há vaga" and a bill; pay one → confirmed, the others get "Vaga já ocupada".
Reminders and day 7 only happen at the 09:00 run.

**Open for Renato:**
1. **Email wording**: Renato is reviewing it (he asked to). Eight emails, all in `camp.ts`: sign-up received,
   reminder, moved to waiting list (unpaid), lost the seat to a week, há vaga, vaga já ocupada, vaga confirmada, and
   the older manual "Inscrição confirmada" (which still says "Pagar sinal").
2. With a week taking a single day's held seat, the family that loses it has done nothing wrong and may have been
   about to pay. Renato chose this; the email explains it.

## 🏕️ 2026-11-17: camp days "not saving" in admin — fixed in #158, in prod since 2026-11-18 (#159)

**Problem (reported by Renato, on prod).** In Admin → Campos (`/admin/camps`), a day added to a camp disappeared
after a refresh. The days **were saved** (`_apps/arcoiris/campDays`); loading them failed. `CampsAdminPage.tsx`
queried `campDays` with `where('campId') + orderBy('date')` and `campSubscriptions` with `orderBy('createdAt')`.
Both need a composite index that exists neither in `firestore.indexes.json` nor on dev/prod (checked with
`gcloud firestore indexes composite list`), and the load had no `catch`, so the list just stayed empty.

**Fix (#158, branch `agent/kidclub-camp-days`, worktree `.claude/worktrees/kidclub-camp-days`).** Query by `campId`
only, sort in the browser, show an error if the load fails. Not built or typechecked locally; CI does it.

**Next step.** Renato checks on dev (open a camp, add a day, refresh), merges #158, then promotes `staging` → `main`.
Days saved on prod while it was broken will show up once the fix is there, so expect duplicates if the same day was
entered several times: delete the extras from the list. Remove the worktree after the merge.

## 🗑️ 2026-11-17: Registo de Horas (timesheets page) removed — #161, in prod since 2026-11-18 (#159)

Renato: not in use, delete it for now. The page (`/admin/timesheets`) was broken anyway: its monthly query needed a
composite index that doesn't exist, and its "generate" buttons read/wrote `dailySchedules` and `timesheets` at the
database root, which the rules refuse. Removed: the page, its two modals, the route, the sidebar link and the
generators in `employeeService.ts`. **Kept:** the `timesheets` / `dailySchedules` rules in `firestore.rules` and any
data in Firestore (nothing deleted). Branch `agent/kidclub-remove-timesheets`, worktree
`.claude/worktrees/kidclub-remove-timesheets`; not built locally, CI does it.

**Still open, found in the same sweep:** `employeeService.ts` reads/writes `employmentContracts` at the database root
while the rules only cover `_apps/arcoiris/employmentContracts`, so contract reads/writes from the HR pages are
probably refused (not traced). `components/Calendar.tsx` reads root `bookings` the same way (not traced).

## 🚀 2026-11-11: everything on `staging` is in prod (promotion #141). `main` = `staging`, no open PRs

**What happened.** #135 (study-enroll hotfix) merged into `main` at ~11:20 UTC. Then #136, #138, #139, #125 (FinHub v2)
and #137 merged into `staging`, and #141 promoted `staging` → `main`: prod deploy green before the merge (12:54 UTC) and
again after it; `sync-staging` fast-forwarded `staging`. All worktrees were removed.

**In prod for the first time with #141:** one-off events (#110), the Vendus listing fix (#116), the transport board
(#138), vehicle costs (#139), the enroll funnel (#137), FinHub v2 (#125). Domotics code is on `main` but doesn't deploy
to prod (`deploy_domotics: false`).

**Checked on prod, read-only (2026-11-11 ~13:00 UTC):** all 15 composite indexes READY; scheduler jobs
`expireAdhocHolds` (every 10 min) and `enrollFunnelWeekly` (Mondays 08:00) ENABLED; the 11 new functions ACTIVE;
kidclub.pt, kidclub.pt/eventos and the FinHub site answer 200 with the new build. TTL on `expireAt` is ACTIVE on prod
for `clientEvents` and `clientErrors` (Renato ran it before the promotion).

**NOT done: nobody has clicked through any of it on prod.** Renato's list:
1. The study-room links from the hotfix ("+ Transporte" / "+ Sala de Estudo" on a child).
2. `/admin/transportes` (the board shows prod's real subscriptions; it stores only its own plan).
3. Vehicle costs on the Resumo Financeiro: enter prod's values (steps 1–3 in the 🚐 transport costs section). Until
   then the page shows the old single-van figures.
4. `/eventos` and one event end to end. The Vendus invoice for an event bill can only be verified in prod.
5. Monday 2026-11-16, 08:00: the first enrollment funnel email from prod. Check "Contas novas" isn't "indisponível".
6. The IVA page: KidClub rows should be there (#116).

**Next for the repo:** restructure of the monorepo along the Google Cloud project pairs (KidClub vs NoisySource), see
`infra/gcp/HANDOFF-gcp-reorg.md`. `test:rules:client-events` is still missing from the root `package.json`; add it then.

**Before that:** 2026-11-11 (merge states of #135–#139 only; the 🚐 transport board section is from 2026-11-09, the enroll funnel section from 2026-11-05. 2026-10-31 the 🧾 hotfix section. 2026-10-25 touched the Vendus listing line under ▶️ Start here and the parked shared-custody note. Nothing else re-checked since 2026-10-21)

## 🚐 2026-11-09: Transport board replaces the Transport Planner. `agent/kidclub-transport-board` → `staging` (#138). **IN PROD since 2026-11-11** (promotion #141)

**Why.** KidClub is getting a second vehicle (the owned electric Model X, 5 children, a new driver at
€6/hour; decided by Renato 2026-11-09). The old planner put every child of a period into one run for
one van, and its "optimise" called Google's Routes API from the browser, the API behind the €500
charge (disabled by hand, see `infra/gcp/terraform/project.tf`). Renato planned the two vehicles on a
prototype board instead (a Claude artifact, private to him) and asked for it in the app.

**What's in the branch.**
- `/admin/transportes` (sidebar "🚐 Transportes"; `/admin/transport-planner` redirects there): a week of
  van and car lanes in 5-minute rows. Each run is a solid pick-up box and an outlined drop-off box;
  a pick-up drags its drop-off along, a drop-off moves alone; another vehicle takes the whole run.
  On-board strip, "N de M lugares" overload, must-arrive-by warning, undo, "Destacar novos",
  vehicle filter, phone day tabs. Code: `src/pages/admin/transportBoard/` (pure logic + vitest tests
  in `logic.ts` / `logic.test.ts`; `pnpm --filter kidclub test`). Vehicles live in `VEHICLES` there.
- **Runs come live from the DB** (Renato, 2026-11-09: "the data should come from the DB"). Every leg of
  every active or pending, not-ended transport subscription is a run: child, day, places and the
  requested time come from the subscription (PENDENTE badge when pending). It starts in the van.
  The board stores only its plan for that leg in `_apps/arcoiris/transportRuns/{subId}_{day}_{leg}`:
  vehicle, planned pick-up (only if it differs; the box then says "Pedido às …"), drop-off, must
  arrive by, note, flag. `leg` = position among that day's legs by requested time, so a time change
  keeps the plan, but adding or removing a leg the same day can shift it. A subscription leg's day
  can't be dragged: that's a subscription change. "Repor plano" deletes the stored plan.
- **Planning-only runs** (PLANO badge, "Adicionar só no quadro"): a child who isn't in the DB yet,
  stored whole in the same collection with no `subId`. Delete it once the real subscription exists,
  or the child counts twice. The board never writes to subscriptions or billing; admin-only rule.
- Removed: `TransportPlannerPage.tsx` and `lib/routeSolver.ts` (the Routes API caller). Gone with
  them: the planner's settings "apply to subscriptions" button, which rewrote every active
  subscription's `monthlyFee` with its own discount maths (ignoring `discountOverrides`). Transport
  prices are still edited at `/admin/transport-config`; "rota atribuída / sem rota" is still the
  manual toggle on the subscriptions page. Old `transportRoutes` versions stay in Firestore, unread.
- No seed: nothing to import for the subscriptions. The prototype's own plan (car assignments,
  drop-off times, Lara / Filipa's children / Patrícia's child, who have no subscription) is not
  carried over; re-plan on the board, or ask for a one-off import if that's quicker.

**Next step.** Renato clicks through it on dev (it shows dev's own subscriptions). Then promote
`staging` → `main` as usual; no data step for prod.
**Follow-ups, not built:** costs per vehicle on the Resumo Financeiro (it still has one van and one
driver); a warning when a PLANO run's child now has a subscription; live car position.

## Enroll funnel 2026-11-05: weekly email + form events. `agent/kidclub-enroll-funnel`, PR #137 → `staging` (merged 2026-11-11). **IN PROD since 2026-11-11** (promotion #141)

**Why.** For 7 weeks no parent created a subscription and nobody noticed. The submit button was disabled for study-only
parents, and a disabled button throws nothing, so `clientErrors` and its digest had nothing to report. This makes that
kind of drop-off visible. The cause itself is fixed by the hotfix in the next section, not here.

**What was added.**
- `enrollFunnelWeekly` (`functions/src/kidclub/enrollFunnelWeekly.ts`, pure part and tests in `...Logic.ts`): Mondays
  08:00 Lisbon, europe-west3. Always emails ADMIN_EMAIL, even at all zeros, counts only. Top line: date of the last
  request a parent created, with a warning past 14 days. Then the last 7 days (accounts, profiles, children, requests per
  service), form activity, and families with a child from the last 30 days and no live subscription. A failed read
  shows as "indisponível", never as 0, and the email still goes out.
- `clientEvents` (`src/lib/clientEvents.ts`, hook `src/lib/useEnrollFormEvents.ts`): `enroll_form_opened`,
  `enroll_days_chosen`, `enroll_blocked`, `enroll_submitted`, `enroll_left`, under `_apps/arcoiris/clientEvents`.
  Signed-in only, nothing while editing, 90-day `expireAt`, counts/booleans only. `enroll_left` is the key one: it
  records what state the form was in when the parent gave up. Closing the tab sends it by keepalive `fetch` to the
  Firestore REST API, because the SDK's write can't complete during unload. In-app navigation uses the SDK.
- `firestore.rules`: `clientEvents` is create-only with a shape that can't hold free text. Test:
  `scripts/rules-tests/kidclub-client-events.rules-test.cjs`.
- `PrivacyPolicyPage`: one line under "Interesse legítimo", and the "Última atualização" date. ❓ Renato: review the
  wording. Section 9 of the policy says material changes are communicated by email or a prominent notice; decide whether
  this counts. Nothing was sent. Sections 2 and 4 were not changed.

**Checked.** Functions build OK, 482 tests pass (37 new). `pnpm --filter kidclub build` OK. The app's `tsc` has the same 11
older errors, none in touched files. Emulator with the real rules: new rules test 39/39, `pnpm test:rules` 39/39,
`test:rules:client-errors` 10/10. The hook passed an ad-hoc check under React.StrictMode in jsdom (no false `enroll_left`,
one event of each kind, edit mode silent, throwing or rejected writes never reach the form), and the real keepalive body
passed the real rules on the emulator; that check isn't in the repo, as the app has no DOM test setup. On dev: the deploy
went green, the scheduler job ran once and wrote the outbox doc with no "indisponível", so `listUsers` works there, and TTL
on `clientEvents` is ACTIVE. `clientErrors` still has no TTL on dev; left as is. **Not checked: the forms in a real browser,
including the keepalive write on tab close, and anything on prod.**

**Test on dev (nobody has clicked through this yet).** Use a real test-parent account, not impersonation: impersonated
events are left out of the email, and the admin token passes every rule.
1. "+ Transporte" on a child, pick a day, switch transport off on it, then "← Voltar". `clientEvents` should get opened,
   days_chosen and left, with `studyDays` above 0, `transportDays` 0 and `submitEnabled` false.
2. Same, but close the tab instead of going back. This is the keepalive path, which hasn't run in a real browser yet.
3. Submit a form: `enroll_submitted` and no `enroll_left`. Edit a pending request: nothing at all.
4. `gcloud scheduler jobs run firebase-schedule-enrollFunnelWeekly-europe-west3 --location europe-west3 --project kidclub-dev`
   writes the email to `emailOutbox`. Dev never sends it, since Gmail is prod-only (`externalGuard.ts`): the doc ends in
   `status: error` with the guard's message, and the content is in its `subject` and `html` fields. So the first email
   that actually reaches an inbox is prod's first Monday after this ships.

**Merged into `staging` 2026-11-11**, after #125 (FinHub v2), #136, #138 and #139. The `DROP BEFORE MERGE` commit
(#125's rules carried along) is in the history but changes nothing: with #125 merged first, this PR's only rules
difference against `staging` was its own `clientEvents` block (checked before merging).
**Still to do:** `test:rules:client-events` is not in the root `package.json`. It was left out because any change to that
file makes `deploy-parts.mjs` deploy everything on dev. Add it with the next change that touches that file (the exact
command is at the top of `scripts/rules-tests/kidclub-client-events.rules-test.cjs`).

**Before prod (Renato's call, not done).** Turn on TTL on prod for both collections. The privacy line promises 90 days,
and `clientErrors` TTL is still not configured there:
`gcloud firestore fields ttls update expireAt --collection-group=clientEvents --enable-ttl --project rainbow-prod-2454b`
and the same with `--collection-group=clientErrors`. Then check the first Monday email arrives from prod, and that "Contas
novas" isn't "indisponível": `listUsers` was only exercised on dev.

**Left as is (reported, not fixed).**
- A request an admin creates while acting for a family carries the parent's `userId` and no `source`, so it counts as a
  parent's. Older ones were stamped with the admin's uid and are excluded as staff.
- `source: 'web'` is what `ClaimSubscriptionsPage` writes when a parent claims an admin-created subscription, overwriting
  `manual`. The email treats it as not created by a parent, so it doesn't give "last request" a false fresh date.
- Families have no "profile completed" date, so that count is families created in the last 7 days that are complete.
- A family with only cancelled subscriptions counts as "sem inscrição" in the email but isn't listed by "Mostrar famílias
  sem inscrições", which only shows families with no subscription at all. The email says so.
- A tab killed in the background sends nothing, so the email also shows "sem saída registada" (opened, no submit or leave).
- Firebase Analytics still starts with no consent step (see the hotfix findings below). Out of scope here.

**Before that:** 2026-11-05 (the study-enroll hotfix section just below only; nothing else re-checked. The 🧾 2026-10-31 section under it still says "NOT merged", but #128 has since merged)

**Before that:** 2026-10-31 (the 🧾 hotfix section only. 2026-10-25 touched the Vendus listing line under ▶️ Start here and the parked shared-custody note. Nothing else re-checked since 2026-10-21)

## Hotfix 2026-11-05: parents couldn't enroll in the study room on its own. `hotfix/kidclub-study-enroll-link`, PR #135 → `main` (**merged and deployed to prod 2026-11-11**); #136 merged into `staging` the same day

**State (2026-11-11).** #135 merged; the prod deploy was green (kidclub.pt served the new build at 11:24 UTC). Nobody has clicked through the new links on prod yet. What follows in this paragraph is the pre-merge note.
Branch protection isn't enforced, so check the merge run is green yourself. The dev preview is #136
(`sync/hotfix-study-enroll-to-staging` → `staging`). Merging #136 after #135 also does the main→staging sync.

**Cause.** Commit 2c28343 (2026-09-13) removed the links to `/client/enroll/study?childId=…`. Every "+ Inscrever" then
went to `/client/enroll/transport?childId=…`, a page titled "Transporte Escolar". That page offers a Sala de Estudo
toggle, but `TransportEnrollPage` requires a transport day (`isValid`) and disables the submit button without one. A
parent who picked only study days got a grey button and no message: the red hint only shows once a transport day is
selected. `StudyRoomEnrollPage` is routed and unchanged, but it had no way in for a new subscription.

**The fix (frontend only: no rules, functions or data).**
- `ChildManagementPage`, `MySubscriptionsPage`: "+ Inscrever" on each child is now two links, "+ Transporte" and
  "+ Sala de Estudo". `ChildDetailPage`: the same two replace "+ Add Subscription". The rest of that page stays in
  English. The camps "+ Inscrever" links are unrelated and unchanged.
- `TransportEnrollPage`: when creating a request (not editing) with study days and no trips, an amber message above
  the button says the form needs at least one trip and links to the study form. The button stays disabled.

**Checked:** `pnpm --filter kidclub build` OK. The app's `tsc` has the same 11 older errors, none in touched files.
`pnpm test:rules` passes on the emulator; it covers the query shapes and the parent's study create, not the form
itself. **Nobody has clicked through the new links or message yet.**

**Findings, read-only prod check 2026-11-05** (run just before this hotfix, by the session that asked for it):
- The last parent-created subscription is still 2026-09-18. Since then: one admin manual sub (10-01) and the two
  Renato submitted while impersonating (10-16).
- 6 accounts were created since the 17 Oct fix (10-18, 10-26 x2, 10-29, 10-30, 10-31). 5 completed their profile and
  added a child; none has a subscription. One of the 5 has a party booking. The sixth stopped before completing the
  profile. Three older families also have a child and no subscription (created 09-14 x2, 09-30). Only one admin
  account was excluded, so some could be Renato's tests.
- `clientErrors` holds 6 reports, 5 parent-facing, none on the enroll pages: 4 "Este mês já está pago" on the calendar
  and 1 permission-denied on the per-child calendar (10-20). The digest works (5 emails, 10-21 to 11-03). It couldn't
  catch this bug because a disabled button throws nothing.
- Firebase Analytics IS linked on prod (property 497904998, G-9HM8YLSTEE) and starts with no consent step; the privacy
  policy doesn't mention analytics. ❓ Renato: add consent or remove it. GA data wasn't read (the gcloud token lacks the
  analytics scope).
- `clientErrors` TTL is still not configured on prod.

**Not proven:** what those parents actually wanted. No real parent has completed the transport path since 09-18
either, so a second problem is possible.

**Next steps for Renato:**
1. Contact the parents ("Mostrar famílias sem inscrições" in Famílias e inscrições).
2. Test on dev: both links, then the message (pick a day on the transport form and switch transport off).
3. Merge #135, check the run is green, then merge #136 to sync `staging`.
4. On prod, test both paths with a real new parent account, since impersonation can't reproduce rule bugs. Tick "Não
   pretendo NIF" so no Vendus client is created, and remove the account's family afterwards with "Eliminar família".
5. A follow-up PR into `staging` will add a weekly funnel email and form events.

**Left as is (reported, not fixed):**
- On the transport form, ticking a day turns on both Sala de Estudo and one trip (`toggleWeekday` in
  `WeekSchedulePicker`). So the new message only appears after transport is switched off on every selected day; until
  then the parent sees the red "Preenche a origem e o destino" hint. And a parent who only wants transport requests
  both unless they switch study off. Possibly part of the second problem above.
- The study form link doesn't carry over the days already picked on the transport form.

## 🧾 Hotfix 2026-10-31: absences in paid months, mid-month starts, per-child calendar. `hotfix/kidclub-absences`, PR #128 → `main` (**merged 2026-11-02, in prod**); dev preview #129

Three fixes, all decided by Renato (A on 2026-10-30, B and C on 2026-10-31), shipped as a hotfix off `main`
("today's fixes only", not a staging→main promotion). It replaces PR #126 (closed). The dev preview is
#129 (`sync/hotfix-absences-to-staging` → `staging`, which carries the hotfix with the staging conflicts resolved).
Merging #129 after #128 also does the main→staging sync.

**Before / after merging the `main` PR.** A hotfix PR doesn't deploy when opened; **merging it deploys to prod**
(push to `main`). Branch protection isn't enforced, so check the merge run is green yourself. Then sync `staging`:
the automatic `sync/main-to-staging-*` PR is known to fail. Merging #129 does the sync. After the
prod deploy, watch the functions logs for `[billing] … absence credit … has no open bill` (credit with nowhere to
go) and `no absence carry-over from …` lines. The first recompute of each family can carry credit (or a charge,
see B) from months whose days changed after they were paid, including changes made before this fix (a mid-month
cancellation's tail, a schedule edit). A read-only prod scan before merging would show who; not done.

### A. Mid-month start billed as a full month
**Bug.** A start month is pro-rated only through system absences: `reservationEvents.ts` writes the days before
`startDate` as `CANCELLED` (`changedByRole: "system"`, reason "before subscription start"), and the ≥3-absence
credit lowers the price. The trigger generated from today, and a parent's `startDate` is the moment they enroll,
so the days of the month already gone by were never written. The family paid the full flat month.
**Fix.** Regeneration also creates the current start month's missing pre-start days as those system absences,
past dates included. It only creates: never an existing event (a recorded absence can't be wiped), never a day on
or after `startDate`, never an earlier month or a start month that's over. Then it recomputes the family's bills
once (`autoCreateBillingSchedule`), because event creation doesn't trigger billing. Code: `planRegeneration` /
`resolvePreStartBackfillWindow` (`functions/src/kidclub/reservationEvents.ts`). No data repair needed: a prod scan
found no other affected subscription.
- **Laura's October, fixed by hand in prod (2026-10-30).** 4 system absences (2, 5, 9, 12 Oct) added to study
  `HIJnfN9AnFaryKlPMbiI` (Mon/Fri, start Fri 16 Oct). October bill €108 → €84 (study €24 + €35 enrolment fee +
  €25 insurance), still `pending`.
- **Laura's transport stays pending on purpose.** `y6TexqKSrRBvLvTlH7Ud` is `pending` because she has no
  transport for now (Renato, 2026-10-30). If it's ever approved, first set its `startDate` to the real first day,
  or October gets billed too.
- **João Duarte Silva Lopes, decided** (family `lddlbiV88GtspJNhHCxO`). Renato: João didn't attend. The study line
  (`kQghZAWR98ZHme4MZR9f`, started 21 Sep, cancelled 22 Sep, never had events) was removed from the pending
  September bill `lddlbiV88GtspJNhHCxO_2026-09` in prod on 2026-10-31: €96 → €48, the transport line only, still
  `pending`. His transport sub `5NXyjJ0tRePrK44BzBSq` is also cancelled and has no September events. Nobody
  questioned it, so that line was left as it is.

### B. Days stay changeable in a paid month; the credit goes on the next bill
**Problem (prod).** `setReservationEventStatus` refused any day change once the month's bill was
paid/invoiced/processing ("Este mês já está pago…", lock from c8c4ff1, 2026-10-01). Families pay in the first week
(18 of 27 October bills paid, mostly days 1–8), so on-time payers couldn't report an absence for the rest of the
month. The van never knew, and the credit was lost. Three parents were refused, on 27, 29 and 30 Oct.
**Fix.** The lock is gone (VOIDED and boundary-restore guards unchanged; the admin day editor no longer locks
either). The paid bill is never touched. `functions/src/kidclub/absenceCarryOver.ts` runs a ledger on every
billing recompute. For a closed month M (paid/invoiced/processing/**failed**) and subscription S:
`outstanding = should(M) − granted(M) − carried(M)`.
- `should`: the ≥3 credit on M's current events, priced on M's stored line (amount + its credit + whatever it
  received). `granted`: the line's `absenceCreditAmount`. `carried`: what closed bills already carry from M.
- A credit comes off S's next open line (same service, so the same VAT), never below €0. Any remainder goes to the
  month after. It's recorded as `carriedAbsenceCredits: [{ fromPeriod, amount }]` on the line, already included in
  `amount`. Titles never change (Vendus maps products by title).
- **A negative outstanding is charged back** ("Acerto de faltas", +€): days restored after a credited month was
  paid. That's the exact correction. ❓ Renato: keep it, or never charge back?
- **Nowhere to put it** (S ended, or no later open line): left unapplied and logged as a warning on every
  recompute. Settle by hand if it should stand (e.g. a mid-month cancellation of a paid month).
- **Bills paid before the 2026-09-27 cutover are skipped as a source**: lines with no `absenceCount`, priced by the
  old `excludedDates` model. Their excluded days were migrated as CANCELLED events, so reading them as "0 granted"
  would credit the same days twice. ❓ This deviates from the brief ("treat missing as 0"). It wasn't checked
  against prod data: this session had no prod access. Confirm with a prod read of the 6 pre-cutover paid bills.
- `failed` counts as closed (not recomputable, still payable at its amount). ❓ The brief listed only
  paid/invoiced/processing.
- A month whose open bill is fully covered by credit totals €0 and is auto-cancelled (`autoCancelled`), as any €0
  month already was. It now stores its lines, so the credit shows on the admin page. Parents may not see it in
  Pagamentos.
- Shown on Pagamentos, on the admin billing page, and in the payment-notice email: "Crédito de faltas de Outubro
  2026: −€X". Calendar footer: "Se o mês já estiver pago, o crédito é descontado na fatura do mês seguinte."
- **Vendus:** each line is invoiced as `gross_price = amount` (VAT-inclusive) on the product matched by title
  (study 23%, transport 6%), so a reduced amount invoices at that service's rate. A line can already reach €0
  through its own month's credit; whether Vendus accepts a €0 line wasn't checked.
- Cross-app: billing line `amount` can now include carried credit (`carriedAbsenceCredits`). FinHub doesn't read
  `absenceCreditAmount` today. ❓ Renato: add a Cross-App Data Contracts entry to the root CLAUDE.md if FinHub
  ever derives income per line.

### C. Per-child calendar
`/client/children/:childId/calendar` (`EventCalendarPage`) failed with permission-denied for parents (it queried
subs by `childId` and every family's transport; Patrícia Tavares, 2026-10-20). It now redirects to
`/client/calendar?child=<id>`, which opens with only that child shown. `EventCalendarPage` is deleted, and the
child page links straight to the family calendar.

### Still open (from A, none blocking)
- Changing days inside the start month leaves the old days' elapsed pre-start absences in place and adds the new
  ones' missing ones: removing or swapping days can over-credit that month. Fixing it means voiding past system
  events; Renato's call.
  **Fixed in PR #175 (2026-11-24, not merged yet)** while the start month's bill is still open: see the top section.
- Narrow race: the subscription's own billing trigger can still write a stale bill after A's recompute if it read
  events before they existed (needs a cold start in an unlucky spot).
- `ManualEnrollForm` creates study subs with `familyId: ''`: no events until a family is linked, and if that's
  after the start month, its pre-start days are never written.
- `backfillReservationEvents` (admin callable) writes pre-start days but doesn't recompute bills: run
  "Recalcular tudo" after it.
- `startDate` days are worked out in UTC: enrolling between 00:00 and 01:00 Lisbon summer time gives the previous
  day.

**Tests:** functions 364/364 on `main`'s base (also under `TZ=UTC`): `reservationEvents.test.ts` (A),
`reservationEventsTrigger.test.ts` (A's recompute, B's lock removed), `absenceCarryOver.test.ts` (ledger, parity
with `reconcileService`), `billingCarryOver.test.ts` (B through `autoCreateBillingSchedule`). `tsc` clean;
`pnpm --filter kidclub build` OK. The app's `tsc` has 11 older errors, none in files touched here.

## 🚐 2026-11-09: Transport costs per vehicle (second vehicle). `agent/kidclub-vehicle-costs`, PR #139 → `staging` (merged 2026-11-11). **IN PROD since 2026-11-11** (promotion #141); prod's cost values NOT entered yet

(Placed here, not at the top, so it doesn't conflict with #138's STATUS edit. The "Last updated" line above
doesn't mention it for the same reason.)

**Why.** Renato decided on 2026-11-09 that KidClub runs a second vehicle: the electric Tesla Model X it already
owns (vehicle €0/month, 5 children), with a new driver paid €6/hour. The Resumo Financeiro costed transport as
one van and one driver.

**What changed.**
- **Model** (`packages/shared/models/Transportation.ts`): `TransportationConfig.vehicles?: TransportVehicle[]`
  (`id`, `label`, `seats` = children carried, `vehicleMonthlyCost`, `driverMonthlyCost`,
  `electricityMonthlyCost`). Read only through `vehiclesOf(config)`. A doc with no list (prod and dev today) is one
  van, "Carrinha" (id `van`), built from `vanCapacity` / `vanMonthlyCost` / `driverMonthlyCost` /
  `electricityMonthlyCost`. No migration. The old fields stay in the doc; once a list is saved, nothing reads them.
- **Resumo Financeiro** (`/admin/financial-summary`): transport cost = each vehicle's three costs × months, summed
  (`transportCosts`, `src/lib/transportCosts.ts`, with tests). Margin, the discount scenario and break-even all use
  it. The Transporte card shows the costs per vehicle. Custos Fixos → 🚌 Transporte edits each vehicle's name,
  lugares, Viatura / Motorista / Eletricidade, has "+ Adicionar viatura", and × removes one (never the last).
  Any edit writes the whole list to `config/transportation.vehicles`. On an old doc the first edit writes the van
  from the old fields, plus the change, so the van's numbers don't move. "Motorista à hora? Calcular" is a hint
  only: hours a week × €6 × 4,33, never saved (open by default on a vehicle whose driver cost is 0).
- `saveTransportationConfig` (planner ⚙ settings, `/admin/transport-config`) no longer writes `vehicles`: both send
  the whole doc back as loaded and would overwrite the list with a stale copy.
- VAT: these inputs had no VAT label and still don't; amounts are stored as typed, as before.
- Tests: `pnpm --filter kidclub test` (vitest, added exactly as #138 adds it). Build OK; `tsc` has the same 11 old
  errors, none in touched files.

**Next step: Renato on dev, then the same on prod after promotion.** The agent wrote no config values anywhere.
1. Resumo Financeiro → Custos Fixos → 🚌 Transporte: the Carrinha shows the same three values as before, and the
   Custos fixos / Lucro figures haven't moved.
2. "+ Adicionar viatura" → rename "Viatura 2" (e.g. Tesla Model X), lugares 5, Viatura blank (€0), Motorista from
   the hint (hours a week × €6 × 4,33), Eletricidade.
3. ❓ The old single electricity figure now sits on the Carrinha. If it covered charging both cars, move the Tesla's
   share to the Tesla.
4. On prod, after the `staging` → `main` promotion: steps 1–3 with prod's own values (they differ from dev's).

**Still reads the old fields, on purpose:** the old Transport Planner (`TransportPlannerPage.tsx`) uses
`vanMonthlyCost` for its own estimate and edits it in ⚙ "€/mês fixo". Not touched, because #138 deletes that page.
Until #138 merges: once a vehicle list is saved, the planner's "€/mês fixo" moves only the planner's own estimate,
not the Resumo. The planner's `vanCapacity` (route solver) is also separate from the Carrinha's lugares here.
Nothing in `functions/`, FinHub or the rest of `packages/shared` reads these fields.

**Follow-ups:**
- The transport board (#138) could read `vehiclesOf(config)` for labels and seats instead of its `VEHICLES`
  constant, once both merge. The van from the old fields is id `van`, like the board's; a vehicle added on the
  Resumo gets a generated `v-…` id, not the board's `car`, so map it or rename it.
- After #138 merges (planner gone): make `vanMonthlyCost` optional in the model.
- Out of scope, unchanged: `services/eventService.ts` "Driver Wage" events (first driver found; planned rebuild).

**Risk:** nothing prod-touching, no external API calls. The only new write is `config/transportation.vehicles`,
and only when someone edits a vehicle on the Resumo.

## 🎃 One-off events (Halloween, strike days) — PR #110 → `staging`: on dev since 2026-10-21. **IN PROD since 2026-11-11** (promotion #141); not clicked through on prod yet

**What it is.** Anyone can sign children up for a one-off event, with or without a KidClub account.
Events have their own prices and per-day capacity. Public pages: `/eventos` (list),
`/eventos/:eventId` (signup), `/eventos/inscricao/:id?t=<token>` (the registration's own page: pay,
status, invoice). Admin: **Campos e eventos → 🎃 Eventos pontuais** (`/admin/eventos`). The landing page
shows a "Próximos eventos" strip while something is published.

**Renato's decisions (2026-10-20):**
1. Public price, plus an optional lower **member price** per day for KidClub families.
2. An event can have **several days**, each with its own capacity and price; parents pick the days.
3. **Guests pay right away by MB WAY.** Their seats are held 30 min, then released. Anyone paying another
   way is added by an admin as a walk-in and marked paid by transfer.
4. **Only an admin cancels.** A paid registration is flagged `refundPending`; the refund or credit note is
   done by hand.

**How it works (code: `functions/src/kidclub/adhocEvents.ts`, pure logic + tests in `adhocEventLogic.ts`).**
- Collections: `_apps/arcoiris/adhocEvents` and `adhocEventRegistrations`. Not `events`, which belongs to
  the calendar. Model: `packages/shared/models/AdhocEvent.ts`.
- **Seats:** `days[].taken` (held + confirmed) changes only inside transactions. The rules allow no client
  writes at all, and admins edit through `saveAdhocEvent`, which keeps the server's counts.
- **Guest:** `registerForAdhocEvent` → `held` + its own bill (`billing.type: "event"`, `familyId: ""`,
  `userId: ""`, `guestNif` if given). `payAdhocRegistration` (by link token) → MB WAY. The code is
  shared with `initiateMbwayPayment` through the new `startMbwayPayment`; `initiateMbwayPayment` behaves
  the same. Once paid (webhook or `markBillingPaid`), `onAdhocBillingPaid` confirms it and emails
  "Inscrição confirmada". `expireAdhocHolds` (every 10 min) releases unpaid holds, but never while MB WAY
  is `processing`. Paid after expiry: confirmed anyway, seats taken again, and if the day is over capacity
  it's flagged `overCapacity` for the admin.
- **Family:** member price. **Pay now** works the same way, and the bill also shows on their Pagamentos
  page. **Monthly bill** is confirmed at once and gets a `billingPeriod`: the event's month, or the next
  month whose bill is still `pending`/doesn't exist yet. `computeLineItems` (`fetchEventLines` in
  `billing.ts`) adds one `type: "event"` line per child, and `onAdhocRegistrationBillingSync` recomputes
  the family on confirm/cancel.
- **Invoices:** event lines are `PRODUCT_STUDY` (23%), like camps. A guest without a NIF gets Consumidor
  final. A guest with a NIF gets that NIF's existing Vendus client, used as-is and never renamed (new
  `findOrCreateClientByNif`). A guest's "Fatura disponível" email links to the registration page, which
  downloads the PDF by token (`getInvoicePdf` accepts `registrationId` + `token`).
- **Caps (public endpoints that reach EasyPay):** 100 guest signups and 150 token MB WAY starts per Lisbon
  day (`rateLimits/adhoc*`), 3 MB WAY attempts per registration, 4 children per registration. No email goes
  to a guest before they've paid.

**Tested.** After merging `staging` (#109 parties, #108 pnpm 10) on 2026-10-21: 356 functions unit tests
pass. The new ones are `adhocEventLogic.test.ts` and `adhocEventParity.test.ts`, plus guest invoicing and the
monthly-bill trigger in `billing.test.ts`. `pnpm test:rules` and `pnpm test:rules:adhoc-events` (18/18) pass.
`pnpm test:emulator:adhoc-events` passes 29/29 end to end on the Firestore, Auth and Functions emulators. The
monthly-bill recompute can't run in the emulator: firebase-tools 14's admin proxy drops
`admin.firestore.FieldValue`, and `sendEmailFromOutbox` crashes there the same way. It's unit-tested instead.

**On dev (2026-10-21, deploy run 39629573346, all green).** Checked by hand: the 9 functions are ACTIVE,
including `expireAdhocHolds` with its scheduler job ENABLED (every 10 min). The 4 indexes are READY.
`getAdhocRegistration` answers, and a signed-out visitor can list published events but not all of them
(403). `/eventos` and `/admin/eventos` are served. No errors in the new functions' logs.

**Next step: Renato's click-through on dev** (https://kidclub-dev-arcoiris.web.app). Gmail and Vendus are
blocked on dev by design: no emails go out, and a paid bill shows `invoiceError` instead of an invoice.
That's expected.
- *Setup:* `/admin/eventos` → + Novo: 2 days. Day 1: 3 seats, €25, member €20. Day 2: 2 seats, €30, no
  member price. Tick Publicado and Inscrições abertas.
- *Guest (incognito):* landing strip → event → 2 kids on day 1 → registration page shows €50 and a 30:00
  countdown → MB WAY → approve in the EasyPay sandbox → turns "Inscrição confirmada" by itself. Same
  email+child+day again → "já está inscrito(a)". 2 more kids on day 1 → "Sem vagas"; 1 kid → OK, day now
  Esgotado. Leave one unpaid ~40 min → "A reserva expirou", seat back. Decline an MB WAY → retry offered
  (3 max).
- *Family (sign in, or 👁 Ver como cliente, then 🎃 Eventos):* "preço de cliente", €25 struck → €20, own
  children as checkboxes. "Juntar à mensalidade" → confirmed, and a line appears on that month's bill in
  Faturação (the next month's if that one is paid). "Pagar agora" → MB WAY → confirmed; the bill is also in
  Pagamentos. "As minhas inscrições" on `/eventos`.
- *Admin:* cancel the monthly one (line leaves the bill, seat back). Cancel a paid one → ⚠️ refund flag.
  Inscrição presencial → doesn't expire → Marcar como pago (transferência). Copiar link → pay from incognito.
  📋 Lista → print. Edit capacity and price (existing signups keep their price); removing a day with signups
  is refused. Untick Inscrições abertas / Publicado. Apagar only works with no signups.

**Only verifiable in prod:** the Vendus invoice for event bills (guest Consumidor final, guest with NIF,
family pay-now, family monthly line) and the emails ("Inscrição confirmada", a guest's "Fatura disponível"
with the registration link). All are unit-tested and the outbox content is emulator-tested; none has reached
Vendus or Gmail.

**Prod path:** Renato OKs dev → merge #110 into `staging` → open the `staging` → `main` promotion (it deploys prod
pre-merge) → check it's green → merge. Then in prod: indexes READY, `expireAdhocHolds` job ENABLED, `/eventos`
loads. Watch the first real event's first paid signup (invoice + emails). If anything else merges into
`staging` first (e.g. #106 domotics, open), it ships in the same promotion.

**Different from parties (#109), on purpose:** a public party request matches or creates a `families` doc by
email. An event guest gets no family; their NIF rides on the bill. Matching a typed email can't safely grant
the member price, and one-off guests would crowd Famílias e inscrições. Align later if wanted.

**Open questions for Renato:**
- Vendus product: event lines are invoiced as "Serviço de apoio ao ensino" (PRODUCT_STUDY, 23%), like
  camps and party deposits. Should there be a dedicated Vendus product such as "Atividades / Eventos"?
  Changing it means a new id in `vendus.ts` and `KIDCLUB_VAT.event` together.
- `/terms` and `/privacy`: the signup form makes parents accept them. Do they cover events (photos, health
  data, cancellations and refunds)? Health notes of guests' children are kept indefinitely. Should they be
  deleted N months after the event?
- Should the admin get an email for each new registration? There's none now; the admin page shows everything.
- FinHub / Resumo Financeiro don't count event revenue yet (see the root CLAUDE.md data contract).
- Camps (`/admin/camps`) overlap with this: two legacy models, account-only, and capacity that can
  overbook. Fold them into events later?

**Risky / in flight:** new **unauthenticated** callables (`registerForAdhocEvent`, `getAdhocRegistration`,
`payAdhocRegistration`, `getInvoicePdf` by token) are capped as above. `onAdhocBillingPaid` runs on every
billing doc update; it exits at once unless `type === "event"`. `expireAdhocHolds` is one more Cloud
Scheduler job (8 scheduled functions now; ~$0.10/month past the 3 free). The new callables are deliberately
**not** in Terraform's `callable_functions` yet (see the note in `functions.tf`): add them in a follow-up,
after the first real deploy.

## ▶️ Start here (left 2026-10-21)

**🧾 Vendus listing bug (2026-10-25): PR #116 → `staging`. IN PROD since 2026-11-11 (promotion #141); the IVA page check on prod is still to do.** `listDocuments` (`vendus.ts`) filtered
with `date_from`/`date_to`, which live Vendus rejects with 403 `P001`, so `getKidclubVatSummary` (FinHub → IVA,
NoisyPhocus) failed. #116 switches it to `since`/`until` with `per_page=50` and a 40-page cap, and treats Vendus's
empty-page answer (404 `A001` "No data", verified live 2026-10-25) as the end of the list. It reaches prod only via
the next `staging` → `main` promotion. After that, check the IVA page on prod: the KidClub rows should be there with no
"Erro Vendus" banner.

**Parties are live in prod** (#109 promoted with #111, merged 2026-10-21 15:32 UTC). That covers the deposit bill
and emails at confirmation, and booking without an account at `kidclub.pt/festas`. Section 🎈 below has the details.
Next for parties:
- **Ana Ferreira's deposit (€162.98) is waiting for her to pay.** Re-confirmed 2026-10-21: the bill
  `partyDeposit_aZPID1Hp3TnTUMjR0L0I` exists and her confirmation email was sent, with the payment link (checked
  in prod: the link opens her booking). If it's still `pending` in a few days, give her a call.
- **The first real public request** will be the first time `requestPartyBooking` runs in prod. When it arrives,
  check the booking (`source: public`), its family, and that both emails went out (`party_request_` / `party_received_`).
- Follow-ups, none urgent: see "Open" and "Open (public parties)" in the 🎈 section.

**Carried over from 2026-10-17. Not re-checked on 2026-10-21, so confirm before relying on it:**
1. **Confirm a real parent enrollment landed** after 2026-10-17 09:00 UTC. Look for a new `pending` sub on
   Famílias e inscrições that a parent created, not an admin. As of 09:20 UTC there were none yet, which was
   expected that soon. If none appear within a few days, check "🚨 Erros dos clientes" before assuming
   it's fixed.
2. **Check "🚨 Erros dos clientes" and the 08:00 digest email.** The first digest goes out 2026-10-18,
   and only if something failed. This is the new early warning for the same class of bug.
3. **Laura Silva's 2 requests are ready to approve.** Owner fields fixed 2026-10-17 (see below).
4. **Call the 3 parents** listed under the prod-bug section. They may have tried to enroll and silently failed.
5. **#99 also shipped everything else that was on `staging`.** That includes #93 (NIF / "Consumidor final")
   and #89 (VAT on subscriptions); the party-pricing and bank-transfer sections were already on `main`.
   Their sections below used to say "NOT in prod". Read each one's before/after-prod steps and confirm they
   were done.
6. Follow-ups, none urgent: per-child calendar still broken for parents; `clientErrors` TTL not enabled;
   rules tests not in CI. Details in the two sections below.

**Parked 2026-10-25: shared custody** (divorced parents, one child, alternating weeks, separate bills and
invoices). The design is agreed in outline, with 4 open decisions; nothing is built. Read the first Backlog entry
before picking it up. The entry after it (the quinzenal pattern isn't calendar weeks) may affect current
customers, so it's worth a prod check on its own.

**Branch state (2026-10-21, after #111):** `main` and `staging` match in content.

## 🎈 Parties: deposit bill + emails at confirmation, and booking without an account (2026-10-20/21): IN PROD

PR #109 → `staging`, then promoted with #111 (prod deploy green, merged 2026-10-21 15:32 UTC). Renato tested it on dev
first. The second half ("Parties without an account", below) was added on 2026-10-21 to the same PR. Checked in prod
after the deploy, without logging in: `config/party` is readable, `config/billing` and `partyLinks` are refused.

**Why.** Confirming a party did nothing else. The 50% deposit bill only existed after the parent opened the party
page and tapped "Pagar sinal", so nothing showed under Pagamentos. There were no party emails at all. While
impersonating, "As minhas festas" was empty and a booking made there carried the admin's identity.

**What changed** (branch `agent/kidclub-party-billing`):
- **Confirmation creates the bill** (`onPartyBookingStatusNotify`, `functions/src/kidclub/partyBookings.ts`). When a
  booking's status becomes `confirmed`, the deposit bill is created. It's the same shape as before: `type: party_deposit`,
  50% of the total **com IVA**. It goes to the family's parent (`primaryContact.userId`, falling back to `booking.userId`),
  with the family's payment method (else `mbway`). The parent is emailed the date, the deposit (IVA incluído) and the
  party page link, and told it's also in Pagamentos.
- **Rejection** (`pending → rejected`) emails the parent the reason, with no bill. Festas → Rejeitar now asks for an
  optional reason (it never did, so `statusReason` was always empty). Confirmar now asks first, and says what will happen.
- **New request** → email to `admin@kidclub.pt` (`onPartyBookingCreated`).
- Editing a booking without changing its status does nothing, nor does any other status change.
- **One bill per booking, whatever happens.** `ensurePartyDeposit` (`partyDeposit.ts`) is shared by the trigger and the
  `createPartyDeposit` callable. It returns an existing deposit, including old ones with random ids. Otherwise it creates
  `billing/partyDeposit_<bookingId>` with `create()` in a transaction. Emails have fixed outbox ids
  (`party_request_/party_confirmed_/party_rejected_<bookingId>`), so a redelivered event sends nothing twice.
- `createPartyDeposit` stays as the fallback. The bill is owned by the family's parent, not the caller; admins may call
  it; errors now reach the page instead of "internal".
- **Party page** follows the bill live: paid, awaiting confirmation, or payable with MB WAY. Card/Multibanco are gone
  (already off server-side). "Pagar sinal" only shows when there is no bill.
- **Impersonation:** the list queries by `familyId` while impersonating; new bookings are stamped via
  `familyService.owner()`.
- Tests: functions **282/282**, of which 36 are new (`partyDeposit.test.ts`, `partyDepositLogic.test.ts`), covering
  idempotency, owner, amount and status transitions. `pnpm test:rules` **31/31** (13 new party query shapes). Functions
  build OK; app typecheck has the same 11 old errors; kidclub + finances builds OK. No new external call: Firestore and
  the existing outbox only.

**Click through on dev** (emails don't send on dev, because the Gmail guard is prod-only. Read them in the Firebase console
under `_apps/arcoiris/emailOutbox/party_*`: `status: error` with the guard message is expected, `subject`/`html` is the
content):
1. As `parent-test@kidclub.pt`, book a party → outbox `party_request_<id>` to admin.
2. Admin → Festas → Confirmar → dialog → OK. Check that `billing/partyDeposit_<id>` exists, with `total` = sinal shown
   on the page, `userId` = the parent, and `createdVia: onPartyBookingStatusNotify`. Outbox `party_confirmed_<id>` exists.
3. As the parent, Pagamentos shows "Sinal — Festa de …". The party page shows "Pagar €X com MB WAY". Pay in the
   EasyPay sandbox, and the page should turn to "Sinal pago" without a reload.
4. Reject another booking with a reason → outbox `party_rejected_<id>` with it. The party page shows it; no bill.
5. Editar on a confirmed booking → no new bill or email.
6. Impersonate the QA family → As minhas festas lists its parties. A booking made while impersonating has the parent's
   `userId`/email.
7. Fallback: delete `billing/partyDeposit_<id>` in the console → party page shows "Pagar sinal" → tapping it recreates
   the same id.

**Bookings confirmed before the deploy** get no automatic bill or email. There was exactly one in prod, Ana Ferreira's
(`aZPID1Hp3TnTUMjR0L0I`). Renato set it back to `pending` and confirmed it again on 2026-10-21, which created the bill
and sent the email (see Start here). Same recipe if one ever turns up again.

**Prod check (2026-10-21, read-only):** `bookings` held exactly one document, Ana's, owned by her own account
(`userId` = her family's `primaryContact.userId`, her email, family has a NIF). No booking carried an admin's identity,
so nothing needed fixing.

**Open:**
- Not done: a deposit bill isn't cancelled if a confirmed booking is later rejected (the UI only offers
  Confirmar/Rejeitar on pending bookings). Editing a confirmed booking's price doesn't change its deposit bill.
- Party deposits are still invoiced under the study-room Vendus product (23%, same rate), as before.

### Parties without an account (2026-10-21, same PR)

**Why.** Anyone can have a party at the club, member or not, but booking needed an account. Renato's decisions
(2026-10-21): request from the landing page with no account; the deposit is paid from the email link, no account;
the form doesn't show free/busy dates (any date can be requested, the admin decides).

**What changed:**
- **Landing page → Festas card → `/festas`**: the booking form in guest mode (`PartyBookingPage guest`): party,
  extras, then the parent's name/email/phone, optional NIF and notes, child's name/age. A hidden honeypot field.
- **`requestPartyBooking`** (callable, public; `functions/src/kidclub/partyPublic.ts`). It validates and **prices on
  the server** (`partySubtotal` in `partyRequestLogic.ts` mirrors the shared `computePartyPrice`; a parity test checks
  both to the cent). It joins the family with that `primaryContact.email` (booking `userId` = its owner, so it also
  shows in their area), or creates a **lead family** (`source: party_request`, no `userId`, NIF if given). Then it
  saves the booking (`source: public`) and its secret link.
  **Limits:** 3 requests per email per 24 h, 20 public requests per 24 h overall (every request queues two emails
  on the Gmail account whose 300/day cap also carries billing emails).
- **Booking link `/festas/reserva/<id>?t=<token>`.** The token lives in `partyLinks/{bookingId}` (closed to every
  client in the rules; `partyLinks.ts`). **Every** party email to a parent now links there, app bookings included:
  "pedido recebido" (new, `party_received_<id>`), "confirmada" with "Pagar sinal", and "rejeitada" ("Fazer novo pedido"
  → `/festas`). The page shows status and price. When confirmed, MB WAY for the deposit (`payPartyDepositByLink`,
  which creates the bill if missing, so bookings confirmed before this deploy can pay too). It follows the bill
  until paid or refused. **Limit:** 5 MB WAY requests per link per hour.
- `startMbwayPayment` was pulled out of `initiateMbwayPayment` (billing.ts), with no behaviour change; both paths use it.
- `claimFamilyByEmail` now also links `bookings`, so a guest who later signs up with that email sees their parties.
- Rules: `config/party` readable by anyone (party types/extras/prices only; checked nothing else is stored there).
  `partyLinks` closed.
- `APP_URL` (email links) now comes from `functions/.env.<project>`; dev links go to `kidclub-dev-arcoiris.web.app`.
- Admin booking card shows the parent's notes and "Pedido feito no site".
- Also fixed (in prod since July): the booking button stayed disabled when the family had no registered children.
- Tests: functions **320/320** (38 new: `partyRequestLogic.test.ts`, public flow in `partyDeposit.test.ts`).
  `pnpm test:rules` **39/39** (8 new). The app typecheck has the same 11 old errors; the kidclub build passes.
  External calls: only EasyPay, via the existing MB WAY code, sandboxed on dev (`EASYPAY_SANDBOX`).

**Click through on dev** (still signed in, because of the dev gate; the public form doesn't need it, it just
works signed in too):
1. Landing page → Festas card → fill the form with a **new email** → "Enviar pedido". You land on the booking page
   with "Pedido enviado!". Firestore: a new `families` doc with `source: party_request` and no `userId`, a
   `bookings` doc with `source: public` and the server's `total`, plus `partyLinks/<id>`. Outbox:
   `party_request_<id>` (admin) and `party_received_<id>` (parent), whose link should open the same page.
2. Admin → Festas → the card shows notes and "Pedido feito no site" → Confirmar. The outbox `party_confirmed_<id>`
   links to the booking page; `billing/partyDeposit_<id>` has `userId: ""`.
3. Open that link → "Pagar sinal" with MB WAY → approve in the EasyPay sandbox → the page turns to "Sinal pago".
4. Same form with an email of an existing dev family → the booking gets that family and its owner's `userId`,
   and shows in that parent's As minhas festas.
5. A 4th request from the same email the same day is refused with a message.

**Open (public parties):**
- A lead family's deposit bill has no owner, so it's paid only through the link. If the parent signs up later,
  `claimFamilyByEmail` gives them the family, bills and bookings.
- Lead families show up wherever all families are listed. They have `source: party_request` if that ever needs
  a filter.
- Typing an existing parent's email attaches the request to that family (the emails still go to that address).
  Accepted: the admin reviews every request.

## 🔴 Prod bug (2026-10-16): parents couldn't enroll. FIXED on prod 2026-10-17 (#96)

**Symptom.** No new pending subscriptions for weeks. A parent (Bruno, child Laura Silva, family
`B5O3HQncgNTzM4e3KGPi`) pressed "Enviar pedido de inscrição" repeatedly and nothing happened.
**The last parent-created subscription before the fix was on 2026-09-18.** About 4 weeks with no parent able to enroll.

**Cause.** Both enroll pages queried `studyroom` / `transportationSubscriptions` by `childId` (duplicate check,
transport coverage). Rules only let a parent query by their own `userId`, and rules aren't filters, so every
parent submit got permission-denied. The pages had `try/finally` with no `catch`, so the error vanished.
The same problem hit the upcoming-session lists on the study and transport subscription pages and the
"As minhas crianças" panel (`reservationEvents` by `subscriptionId` only).
**Impersonating can't reproduce this kind of bug:** Firestore still sees the admin token, which passes every
rule, and before the fix anything submitted while impersonating was stamped with the admin's uid and email.

**Fix (#96, in prod).**
- Parent reads go through `familyService.getChildSubscriptions` / `getFamilySubscriptions`: by `userId` for
  a parent, by child or family when impersonating.
- `reservationEvents` queries add `familyId`. They use the new composite index familyId + subscriptionId
  + date, which is READY on prod.
- The pages now show errors to the parent.
- `familyService.owner()` stamps the family's parent, not the admin, while impersonating.
- "+ Add Subscription" on the child page now opens the enrollment form.
- `pnpm test:rules` runs these query shapes against `firestore.rules` in the emulator (18 checks). It's
  verified at the rules level only; nobody has clicked through it as a real parent yet (see "Start here",
  step 1).

**Done 2026-10-17:** Laura Silva's two requests (study `HIJnfN9AnFaryKlPMbiI`, transport
`y6TexqKSrRBvLvTlH7Ud`) were submitted by Renato while impersonating, so they carried his uid and email.
Renato ran the owner-field fix. Both now have Bruno's `userId` (`UlJUfRqS…`), email `brunofs214@gmail.com`
and guardian name, and are still `pending`. **OK to approve:** the approval email now goes to Bruno.

**Open:**
- **Parents worth a call.** These children were created after go-live and have no subscription pointing at
  them, so each could be a failed attempt:
  - Patrícia Tavares (Camila, 09-30, new family `L5Nz8ZDmpZc0D8ZF7wPV`; her older subs sit in owner-less
    family `dJVtUfA3oDiCJsU2B7LF`)
  - Joana Gomes (Duarte, 09-30)
  - Anabela Gonçalves (Afonso, 10-06)

  Failed attempts left no trace, so there may be others.
- **Not fixed: the per-child calendar** (`/client/children/:id/calendar`, `EventCalendarPage`) is still
  broken for parents. It queries subs by `childId`, and `eventService.getEvents` reads every family's
  transport subscriptions. The family calendar (`/client/calendar`) works. Either rebuild it on
  `reservationEvents` by `familyId`, or redirect it to the family calendar.
- **Follow-up:** wire `pnpm test:rules` and `pnpm test:rules:client-errors` into `ci-checks.yml`. Needs Java
  on the runner, plus the emulator.

## 🚨 Failed-action tracing (2026-10-17). In prod since #99 (2026-10-17)

**Why.** That bug went unnoticed for 4 weeks until a parent phoned. Renato asked for a way to see when
parents try something and it doesn't land: subscriptions, payments and so on.

**What it does.**
- **`src/lib/clientErrors.ts`**, installed in `main.tsx`. It writes a report to
  `_apps/arcoiris/clientErrors` whenever a signed-in user hits any of these:
  - an unhandled promise rejection
  - an uncaught error from our own scripts
  - a `console.error(…, err)` call with an error object among its arguments, which covers the existing
    "catch and log" blocks, including #96's enrollment catches
  - explicit `reportClientError()` calls where a catch only showed a message on screen: payments (single
    and batch pay, proof upload), calendar day changes, profile save, subscription-page actions, party
    booking and deposit/payment.

  **Cost guard:** at most 20 reports per page load, and the same error is deduped for 60 s. Signed-out users
  aren't reported.
- **Rules:** create-only, about yourself, in a fixed shape, with server `createdAt`. Only
  `rainbowAdmin`/`owner` can read or delete. `pnpm test:rules:client-errors` runs 10 checks.
- **Admin → 🛠️ Admin → "🚨 Erros dos clientes"** (`/admin/client-errors`) shows the last 200 reports.
  "Só clientes" (on by default) hides the admin area and impersonation sessions.
- **`clientErrorsDigest`**, a scheduled function that runs at 08:00 Lisbon time. It emails `admin@kidclub.pt`
  the parent-facing failures from the last 24 h, and sends nothing on a quiet day.
- On prod, as of 2026-10-17 09:20 UTC: 0 reports.

**Not yet tried by hand on dev or prod.** Quick check: sign in as a parent and run
`console.error('[test] manual', Object.assign(new Error('boom'), { code: 'test' }))` in the browser console.
The report should show on the admin page. To run the digest now:
`gcloud scheduler jobs run firebase-schedule-clientErrorsDigest-europe-west3 --location europe-west3 --project kidclub-dev`
(then look for a new `emailOutbox` doc).

**Open / follow-ups:**
- **TTL not enabled.** Reports carry `expireAt` (90 days out), but nothing deletes them until a TTL policy
  exists. It's one command per project; Renato runs the prod one:
  `gcloud firestore fields ttls update expireAt --collection-group=clientErrors --enable-ttl --project <kidclub-dev|rainbow-prod-2454b>`.
  Or add a `google_firestore_field` to Terraform.
- Server-side function errors aren't covered; they're in Cloud Logging. A Cloud Monitoring alert on
  function error rate would be the server-side counterpart.

## 🧾 No Vendus client without a NIF: "Consumidor final" (2026-10-13) — `agent/kidclub-nif-consumidor-final`, PR #93 → `staging`, IN PROD (on `main` as of 2026-10-17; check its post-deploy steps were done)

**Decision (Renato, 2026-10-13): option B**, chosen over keeping named NIF-less clients (background: the
2026-10-11 client-loop section below and its "Update 2026-10-12"). A family without a NIF is invoiced to
"Consumidor final", with no Vendus client. **Legacy NIF-less families are now Consumidor final too**,
including the ~10 holding an old NIF-less `vendusClientId` (the id stays on the doc, unused; nothing is
deleted in Vendus). **Verified on live Vendus 2026-10-13, before this branch:** a test-mode `POST /documents/`
(`type: FR`, `mode: tests`, no `client`) returned 201, document `FR T01P2026/1`, `client: null`, and the
client count didn't change. Vendus accepts it and doesn't create a client.

**What the PR does**
- `billing.ts`: no NIF → `createInvoice(null, …)`, no `client` field, nothing created or updated in Vendus,
  family doc untouched. NIF → as before (ensure the client if there's no `vendusClientId`, invoice it). "No NIF"
  = `nif` missing, blank or `999999990` (`familyInvoiceNif`); the old placeholder logic is gone. A stored
  *invalid* NIF still goes the NIF way and fails at Vendus with `invoiceError`, as before (not silently
  Consumidor final).
- `syncVendusClient`: families without a NIF are skipped, no Vendus call; a stale `vendusSyncError` on them is
  deleted. #91's change detection, `vendusSyncError` and write-back-only-if-changed are unchanged.
- NIF added later (`createOrUpdateClient`): with a NIF and a `vendusClientId`, it first reads that client
  (`GET /clients/{id}/`). If it has no NIF **or a different one**, it's left alone: NIF lookup → link, else
  create (50/day cap); the sync write-back re-links the family. A NIF is never PATCHed onto a client that has
  none, so the unverified "Vendus refuses a NIF change" case is gone. Cost: one Vendus GET per sync of a family
  with a NIF and a client (syncs only run when a synced field changes). #91's "duplicado → re-link" stays as a
  fallback.
- Profile (setup, A minha conta): NIF required unless "Não pretendo NIF na fatura" → `nifOptOut: true` and
  `nif` deleted; saving a NIF deletes `nifOptOut`. Nobody is sent back through setup (the gate is still
  `profileComplete`); legacy families choose on their next save of A minha conta. Admin "Dados da família":
  same checkbox, clearing a NIF needs it, legacy families still save without touching the NIF; the panel shows
  "Sem NIF / Não pretende (Consumidor final)".
- Pagamentos: no NIF and no opt-out → amber banner "Adicione o seu NIF antes de pagar para que conste na
  fatura" → A minha conta. Payment isn't blocked.
- **Every** recorded invoice gets one "Fatura disponível" email (emailOutbox) with the Pagamentos link (Renato,
  2026-10-14, after testing #93 on dev). Consumidor final invoices add a line asking for the NIF. Failing to
  queue it never affects the invoice.
  - **One per invoice:** only the run that issued and recorded the invoice queues it (the existing
    `invoiceClaimedAt` claim + "already invoiced" check, and the webhook's paid transaction), and the outbox doc
    id is `invoiceReady_<vendusId>`, written with `create()`: a second attempt for the same invoice gets
    ALREADY_EXISTS and queues nothing. A bill re-invoiced on purpose (`retryVendusInvoice` with `force`) is a
    new Vendus document, so that new invoice is emailed too.
  - An invoice issued but not recorded ("criada mas não registada") gets no email; the admin sorts it out.
- Tests: functions 226/226 (new `billing.test.ts`, incl. the webhook's two calls, retries and an outbox failure;
  `syncVendusClient.test.ts`; `vendus.test.ts` updated for the GET-first flow). App typecheck: the same 11 old
  errors; build OK. No Vendus calls, no prod access.

**How parents get invoices — finding and decision (2026-10-14):**
- **Until this PR, no parent got invoice emails from Vendus, with or without a NIF.** A read-only check of 5 prod
  clients, all families with a NIF (381648011, 379980008, 364285165, 374090954, 291428847), found
  `send_email: "no"` on every one. Vendus only emails through a client with `send_email: "yes"`, and
  `syncVendusClient`, which creates most clients, never sends it.
- The only way to get an invoice was the portal (Pagamentos → "Descarregar fatura", `getInvoicePdf`: bill →
  `vendusId`, cached, 100/day cap; works with or without a client). The only emails parents got were
  "Pagamento pendente"; neither the EasyPay webhook nor `markBillingPaid` emails them.
- **Renato's decision: option 1.** The app sends its own "Fatura disponível" email for every invoice, from this
  PR. Vendus's own emails stay off: nothing sets `send_email` on Vendus clients (the sync payload never did).
- `send_email: "yes"` in billing's own client create/link payload (a family with a NIF but no `vendusClientId`
  at invoice time) is **removed (Renato, 2026-10-14)**, so that path can't cause a second email from Vendus.
  Existing clients keep whatever `send_email` they have; the 5 sampled had "no".

**How to test on dev.** Dev skips Vendus entirely (invoicing throws on `kidclub-dev`, the sync returns early), so
the invoice path, the late-NIF re-link and the email can only run on prod.
1. `parent-test@kidclub.pt` (`TEST-FAMILY-QA`, `nif: "999999990"`, which now counts as no NIF) → Pagamentos
   shows the banner; the pay buttons are still there.
2. A minha conta → Guardar → asks to tick the box. Tick "Não pretendo NIF na fatura" → Guardar → doc has
   `nifOptOut: true` and no `nif`; banner gone. Untick, type `123456789` → saves, `nifOptOut` removed. An
   invalid NIF → red error, button disabled.
3. Setup page: set `profileComplete: false` on the QA family in the dev console, reload: same rules.
4. Admin Inscrições → the family → Editar: the checkbox; clearing the NIF without it → error.

**After promotion to prod, check (read-only):**
- The first invoice for a family without a NIF shows "Consumidor final"; the bill has `invoiceNumber`/`vendusId`;
  log `[Vendus] invoice created … client=Consumidor final`; outbox doc `invoiceReady_<vendusId>` is sent and
  asks for the NIF.
- The first invoice for a family with a NIF: one `invoiceReady_<vendusId>` email, sent, without the NIF line,
  and no Vendus email alongside it.
- **No new Vendus client appears** for that family (client count unchanged by that invoice).
- A family with a NIF still invoices to its client (log `client=<id>`).
- The first legacy family that adds a NIF: log `client X has NIF "", not …`, then link or create; its
  `vendusClientId` changes; the old client is untouched.
- Cross-app: root `CLAUDE.md` → "Cross-App Data Contracts": FinHub must link invoices by `invoiceNumber`/
  `vendusId`, never the Vendus client name.

(#91 is merged: in `main`, and in `staging` via #92. The 2026-10-11 section's header below still says OPEN.)

## 🧾 "Tentar faturar novamente" can't issue a second invoice (2026-10-17): PR #101, IN PROD via promotion #104

**The hazard.** Before #74's invoice claim, EasyPay's two concurrent webhook calls could both invoice one bill.
For `oK6GHA7D0f4cRVM3RNZW_2026-09` (Maria Teresa Azevedo), one call got Vendus "A001 … too many documents
simultaneously" and wrote `invoiceError`. The other issued **FR 01P2026/226** and set `invoiced` without clearing
it. `retryVendusInvoice` only refused `invoiced && !invoiceError`, so on that bill "Tentar faturar novamente" would
have reset it to `paid`, deleted the number and issued a **second real Fatura-Recibo**. The admin UI offered the
button on it.

**In prod 2026-10-17 ~11:02 UTC**, deployed by the `staging` → `main` PR #104 before merge (retryvendusinvoice
revision 00033, hosting release 11:02). Smoke check on kidclub.pt (admin, read-only): no "erro de fatura" left
anywhere, and Maria Teresa's row is clean. **Until #104 is merged, prod is ahead of `main`.** Merge it.
**No data fix needed (Renato, 2026-10-17).** The stale `invoiceError` stays on `oK6GHA7D0f4cRVM3RNZW_2026-09`
on purpose. It's harmless now: the bill has an invoice number, so the UI doesn't count it and the retry refuses.
FR 01P2026/226 is its only invoice; no duplicate was ever issued.

**What #101 changes**
- `retryVendusInvoice` refuses (`already-exists`, naming the invoice) whenever the bill has an `invoiceNumber` or
  `vendusId`, whatever the status or `invoiceError`. The logic is in `retryInvoiceLogic.ts`, with tests.
  `force` still overrides; no client sends it. "Fatura … criada mas não registada" is unaffected: its number
  isn't on the bill, so it can still be retried after checking Vendus.
- A successful invoice also deletes `invoiceError`.
- Admin UI: an invoice error only counts as open when no invoice is recorded. One helper,
  `hasOpenInvoiceError` in `packages/shared/models/billingInvoiceState.ts`, drives every place that shows it:
  - the "erro de fatura" tag, count and filter, and the "Fatura por emitir" email audience
  - the retry card in `FamilyBills`
  - the Cobranças badge and its "Fatura por emitir" text
- Tests: functions 246/246; the new guard tests fail on the old code.

**Next step:** none beyond merging #104. The dev test steps in #101's PR body still describe how to see the guard.

## 🧾 VAT on subscriptions — VAT convention PR 2 (2026-10-12) — #89 (`agent/kidclub-vat-pr2`) → `staging`, IN PROD (on `main` as of 2026-10-17; check its post-deploy steps were done)

**What the check found (read-only, dev + prod + invoice FR 01P2026/202).** Families pay exactly the
price the app shows; VAT is already inside it (billing sends each line to Vendus as `gross_price`).
Prod: no bill line is the price + VAT, none is above the shown price. Vendus products: study room,
enrollment fee, insurance **23%**, transport **6%**. The transport page was wrong: it showed
"+ €X IVA" on top, using `config/transportation.vatRate` = **0.23 on prod**, a field billing never
reads. **Renato's decision: fix the page, keep what families pay.**

**What the PR does (display only, no billed amount changes):**
- `packages/shared/models/kidclubVat.ts`: `KIDCLUB_VAT` (rate per service, mirroring the Vendus
  products) and `kidclubVatNote` / `kidclubVatNoteMixed` (split a com-IVA price; mixed totals split
  once per rate, like the invoice).
- Families: transport and study-room detail pages, the child panel and the enrollment price box show
  "IVA incluído · sem IVA €X · IVA 6%/23% €Y". The transport page no longer reads the transport
  config or sibling subscriptions (they only fed the removed line).
- Admin: transport price (planner ⚙ and `/admin/transport-config`), study room €/dia, enrollment fee
  and insurance say "com IVA" with the split; the subscription card shows it under the price. The
  editable transport "IVA (%)" is gone (read-only "IVA 6% … produto Vendus"); `vatRate` is
  deprecated in the model, old docs keep it, no migration. Insurance is labelled once per child and
  school year (it said €/mês).
- Parties: `partyVatBreakdown` and `partyDepositAmount` take the VAT from `vat.ts`; the deposit keeps
  its rounding. `functions/src/kidclub/partyPricingParity.test.ts` pins every subtotal €0–€5000 to the
  cent (the helper's own rounding would have moved ~3% of deposits by 1 cent, so it isn't used there).

**How to test on dev:** `RELEASE-TEST-PLAN.md` §6 V6–V9 (and K2.4). Not clicked through by the agent:
builds, typecheck (no new errors; 11 old ones remain) and the 177 function tests pass.

**Open:**
- Ask the accountant whether insurance should be exempt; today Vendus invoices it at 23%. If so: change
  the Vendus product, then `KIDCLUB_VAT.insurance`.
- `getKidclubVatSummary` (`functions/src/kidclub/vatSummary.ts`) has no sign-in/admin check and is
  callable by `allUsers` (checked on dev): anyone could read KidClub's quarterly sales by VAT rate,
  and each call makes one Vendus request per invoice. Not fixed here; small separate fix.
- Lists and totals (Inscrições list, dashboard, child page totals) still show the com-IVA price
  without the split. Deliberate: the handoff asks for setup and detail pages.

## 🎈 Party prices 2026/27 + IVA + extra quantities (2026-10-07) — branch `agent/party-pricing-vat`, PR → `staging`, code IN PROD (on `main` as of 2026-10-17; check its post-deploy steps were done)

**Prod data already changed (done 2026-10-07, Renato asked).** `config/party` on prod now matches the
"apresentação festas 26_27" PDF. Prod had 0 party bookings and 0 party deposits, so nothing was repriced.
Same config copied to kidclub-dev. Old prod values, for rollback: A 150/14 kids/+7, B 200/+10, C 225/+10;
extras Prato de Fruta 4, Gelatinas (pack 6) 2.5, Pizza 4, Cachorro (pack 4) 5.

| Party type | Base (sem IVA) | Kids incl. | Extra child |
|---|---|---|---|
| A | 150 | 14 | 7 |
| B (lanche simples) | 210 | 14 | 14 |
| C (lanche completo) | 240 | 14 | 17 |

B and C read the PDF's "60€ (criança extra 7€)" / "90€ (criança extra 10€)" as **added on top of A**.
If Renato meant them as standalone, change B/C in Admin → Configuração das Festas.
Extras (sem IVA): Cachorro 2/unidade, Sobremesa 2/unidade, Prato de Fruta 4.5/prato, Pizza 3.5/unidade,
Gelatinas ou iogurtes 3/pack de 6, Convites 6, Poster 100x70 20, Pack decoração temática 55.
The first five carry `perUnit: true` + `unitLabel` — the live prod code ignores those fields until this PR ships.

**What the PR fixes.**
- **Deposit undercharged IVA.** `createPartyDeposit` billed 50% of `Booking.total` (pre-IVA) and Vendus treats
  line amounts as gross: a €150 party gave a €75 invoice instead of €92.25. Now 50% of total + 23%.
- **Client pages hid IVA.** Booking, detail and list pages showed the pre-IVA total as "Total". All party views
  now use `packages/shared/models/partyPricing.ts` and show subtotal / IVA / total / sinal.
- **Quantities.** Per-unit extras get a stepper (client) or number input (admin). Stored in the existing
  `Booking.extrasDetail` map; an extra with no entry counts once, so old bookings price the same.
  `Booking.total` still means the pre-IVA subtotal.

**How to test on dev (after the PR deploy is green):** book a party as a parent with 17 kids, Festa B,
10 cachorros + Pack decoração → summary should read subtotal €327, IVA €75.21, total €402.21, sinal €201.11.
Confirm it as admin, then "Pagar sinal" → the billing doc's `total` should be 201.11.

**Open / not done:**
- Overtime (€5 per 15 min) and "sob consulta" items (bolo, pinturas faciais, pinhatas) aren't modelled.
- `Booking.total` is written by the client; the deposit function trusts it. Recomputing server-side from
  `config/party` would close that — not done here.
- The admin edit form recomputes `total` from the *current* config as soon as a booking is opened, so editing
  an old booking after a price change silently reprices it (pre-existing behaviour).

## 🆕 Bank transfer payments (2026-10-07) — branch `agent/kidclub-bank-transfer`, PR → `staging`, IN PROD (on `main` as of 2026-10-17; check its post-deploy steps were done)

**What it does.** Parents can pay by bank transfer, optionally upload a proof (dev only for now — see
below), and an admin marks the bill
paid by hand, which issues the Vendus invoice exactly like an Easypay payment does.
- **Payment-method bug fixed.** Profile pages saved `families.defaultPaymentMethod`, billing read
  `families.paymentMethod`, so every bill said "mbway". Now one field, `paymentMethod`: profile pages write
  it (and delete the old one); billing reads `paymentMethod ?? defaultPaymentMethod`. The recompute (any
  subscription/absence change, or "Recalcular tudo") copies it onto still-pending bills, so **no data
  migration is needed** — "Recalcular tudo" after the prod deploy fixes every pending bill at once.
  `setPaymentMethod` (unused callable) also fixed: it looked families up by a non-existent top-level `userId`.
- **`markBillingPaid`** (admin): pending/processing/failed → `paid` in a transaction (double-click safe,
  tested: 3 concurrent calls → 1 succeeds), stores `paidAt` (date the transfer arrived), `paymentMethod:
  bank_transfer`, `manualPayment {by, at, note}`, then `createVendusInvoiceForBilling`. A Vendus failure
  lands in `invoiceError`; the existing "Tentar faturar novamente" covers it.
- **`attachPaymentProof`** (parent or admin): files go to Storage
  `_apps/arcoiris/billing/{billingId}/proofs/{timestamp}-{name}`; the callable checks ownership + that the
  object exists and records `paymentProofs[]` + `proofSubmittedAt` on the bill. **Never changes status** —
  no new BillingStatus. A parent upload queues an email to `admin@kidclub.pt` (`ADMIN_EMAIL` in
  notifications.ts).
- **Webhook:** an Easypay success on a bill already paid by manual transfer is now flagged in
  `duplicatePaymentEasypayIds` (the existing "Pagamento em duplicado — devolver" alert) instead of being
  silently ignored. `initiateMbwayPayment` no longer moves a bill paid meanwhile back to `processing`.
- **UI.** Cobranças: "Marcar como pago" modal, "📎 Comprovativo recebido" badge, "Só com comprovativo"
  filter + banner, duplicate/invoice-error badges, "Dados para transferência" panel (edits `config/billing`).
  Pagamentos: bank-transfer bills show IBAN + amount + suggested description ("<nome> — <mês>") with MB WAY
  still one click away; "Enviar comprovativo" on any unpaid bill; "A aguardar confirmação da transferência".

**How to test on dev (kidclub-dev, after the PR's deploy is green):**
1. Cobranças → "Dados para transferência" → Editar → put any test IBAN → Guardar.
2. As a parent (or impersonating one): Conta → Método de pagamento → Transferência bancária → Guardar.
   Pagamentos → an unpaid month shows the IBAN box. "Enviar comprovativo" → pick a PDF/JPEG → the month shows
   "A aguardar confirmação"; an email doc appears in `emailOutbox` (dev never actually sends).
3. As admin: Cobranças → banner "1 mensalidade com comprovativo" → Ver → "Marcar como pago" → confirm.
   **On dev the bill goes to `paid` with `invoiceError` "Vendus invoicing is disabled on kidclub-dev"** —
   expected: dev has no Vendus sandbox and the code refuses to create real invoices from dev. The invoice
   step itself is unchanged code (same function the webhook uses).
4. Try "Marcar como pago" again → refused (failed-precondition).

**⚠️ Before this goes to prod (staging → main):**
- **Fill in the IBAN** (Cobranças → Dados para transferência) right after the prod deploy — and on dev now
  for testing. Value (Renato, 2026-10-07; checksum verified): IBAN `PT50 0010 0000 6456 3890 0018 3`,
  titular `NoisyPhocus, Lda.`. `config/billing` doesn't exist on prod yet; until it's filled in,
  bank-transfer parents see "dados ainda não disponíveis — contacte-nos ou pague por MB WAY". (An agent
  write of this doc to dev/prod Firestore was blocked by the auto-mode classifier — use the panel.)
- **Then "Recalcular tudo"** so pending bills pick up each family's method. Renato OK'd updating them
  (2026-10-07). Prod counts (read-only, 2026-10-07, 41 families): 18 `bank_transfer` → IBAN view first,
  18 `mbway`, 5 with no method (→ billed as mbway). None have the new `paymentMethod` field yet.
- **No manual invoker step.** Checked 2026-10-07: prod's CI SA already has `roles/run.admin` (granted by
  hand, not yet recorded in `iam.tf`), and on dev both new callables got `allUsers` automatically. Spot-check
  `gcloud run services get-iam-policy markbillingpaid --region europe-west3 --project rainbow-prod-2454b`
  after the prod deploy anyway.

**Proof uploads ship hidden on prod (Renato, 2026-10-07: "remove the upload, we'll do it later").**
`VITE_PAYMENT_PROOFS=true` is set only in `.env.staging`, so dev keeps uploads and the prod build hides every
upload entry point (`PAYMENT_PROOFS_ENABLED` in `src/lib/paymentProof.ts`). Backend (`attachPaymentProof`,
`storage.rules`, dev-only storage-rules CI step) stays in place. To turn it on later, as its own PR:
1. Activate Firebase Storage on prod — checked 2026-10-07: **never activated** (no bucket,
   `firebasestorage.googleapis.com` disabled, no storage rules release). Bucket location is permanent;
   recommendation `europe-west3` (EU residency for parents' bank receipts, cents/month) over the free-tier
   `us-east1` that dev uses.
2. Grant `roles/firebaserules.firestoreServiceAgent` to
   `service-237627939595@gcp-sa-firebasestorage.iam.gserviceaccount.com` (only exists after step 1 — a
   `google.prod` Terraform resource for it pushed before step 1 breaks every dev apply). Also record
   `prod_ci_run_admin` in `iam.tf`. These IaC edits are blocked for agents by Claude Code's auto-mode
   classifier — Renato makes them or allows them.
3. **Tighten `storage.rules` first:** `finances/{entityId}/insurances/**` allows any signed-in user, which on
   the shared prod project means any KidClub parent. Change to the `finhubAdmin` role (same as
   `finances_entities` in firestore.rules) before storage rules ever deploy to prod.
4. `deploy_storage_rules: true` in deploy-prod.yml (nothing deployed there yet, so nothing gets replaced),
   then `VITE_PAYMENT_PROOFS=true` in `.env.production`.
Side effect of Storage being off on prod: FinHub insurance uploads can't work on prod either (Finances is
manual-deploy, so likely unnoticed). `studyRoomService.uploadFile` is dead code — no rule needed.

**Open questions for Renato:** IBAN + account holder value; is `admin@kidclub.pt` the right inbox for proof
notifications (hardcoded `ADMIN_EMAIL`, same as enrolment notifications); should the bank-transfer default
stay for families that never actively chose.

## 🔴 Prod bug (2026-10-11): Vendus client-creation loop — #84 in prod since 2026-10-11 23:02 UTC; follow-up `hotfix/vendus-drop-external-ref`, PR #91 merged → `main` 2026-10-13 (its "only AFTER that hotfix is deployed" follow-ups are now unblocked)

**Update 2026-10-12 — read this first.**
- **Invoice printing.** Vendus prints a client's `external_reference` next to the name on every invoice
  (customers saw "Renato Lopes (family:Hi1iPRih3G6yXHrNsaAd)"). So `hotfix/vendus-drop-external-ref` stops
  using it: `createOrUpdateClient(familyId, payload, knownClientId)` PATCHes the family's `vendusClientId`
  (only a Vendus 404 falls through), else looks up by NIF, else creates (still 50/day capped). It never sends
  `external_reference`; `findClientByRef` is gone. Issued invoices are certified and can't change.
- **NIF added after the first invoice** (real: family `8pPhu4JCvGUrpBxsaOeY`, no-NIF client 365352238 → NIF already on
  364285165; prod code re-linked her, she's fine). In #91 a "duplicado" on the known client's PATCH re-links to the
  client holding the NIF. Any other failure, or no client with that NIF, is stored as `vendusSyncError` on the family →
  red badge "Vendus: sincronização falhou" in Inscrições (message in the tooltip). The badge clears on the next
  successful sync, which only runs when a synced field changes; after a manual fix, delete the field by hand.
  Still unverified: whether Vendus refuses a NIF change on a client that already has documents.
- **Follow-up, only AFTER that hotfix is deployed: clear `external_reference` on the 31 prod clients that
  have it** (of 37 linked families). Needs Renato's OK; one-off, not app code.
  - Test first on Renato's own client (family `Hi1iPRih3G6yXHrNsaAd`): does a PATCH with an empty value
    actually clear it? If not, ask Vendus support.
  - Sandra Abreu's client 368953853 (family `nnBmdqT7MEL3tNeTQqbM`) carries her old duplicate family's ref
    `family:2InLz9GcyGy2HeOwAdmT`.
  - Not before the deploy: the #84 code still looks clients up by ref, so a NIF-less family would get a
    duplicate client and a family with a NIF would just get the ref set again.
- **Check before/after the deploy (read-only):** each family whose duplicates were deleted must have
  `vendusClientId` = its kept client. The new code PATCHes that id; if it points at a deleted client, the next
  sync (only when a synced field changes) gets a 404 and, without a NIF, creates one new client.
- **Duplicate cleanup progress.** thaise.ps07 (904) and Patrícia Tavares (803) duplicates: fully deleted.
  Ana Bento: ~197,000 of ~264,000 deleted as of 2026-10-12 19:50 local, by `Claude outputs/delete-ana-bento-duplicates.mjs`
  (untracked, outside git), running on Renato's machine and refilling its own batches. The kept clients
  (377476996, 381268108, 382752714) were tagged with family refs on 2026-10-12, so they're among the 31 to clear.
- **Staging sync.** After #84 the "Sync staging with main" job failed as predicted (run 38182393792; the prod
  deploy job in that run succeeded). Fixed by hand: PR #86 merged `main` into `staging` on 2026-10-12, so
  branch `sync/main-to-staging-38182393792` is redundant and can be deleted. The repo setting is still off
  (`can_approve_pull_request_reviews: false`), so expect the same failure after this hotfix merges: open a
  `main` → `staging` sync PR by hand.

**Symptom.** Prod Vendus `/clients/` reports 10,000 items, which is the API's pagination ceiling. ~9,995 of them
are copies of "Ana Bento" created 2026-09-23 (no NIF, no external_reference). On 2026-10-11 21:38:54–21:45:28 UTC,
`syncVendusClient` logged 904 × "Synced family qgQTaxxSpsUJl5bVpVR5 → Vendus client <new id>". Each was a new
client "thaise.ps07" (thaise.ps07@hotmail.com, no NIF). It only stopped because the instance hit its 256 MiB
memory limit. Found by a read-only investigation the same night. Nothing in Vendus or Firestore was changed.

**Mechanism.**
1. `createOrUpdateClient()` (`functions/src/kidclub/vendus.ts`) looks the client up by
   `external_reference=family:<id>`, but created it WITHOUT `external_reference`. Only the duplicate-NIF
   fallback set it. So the next lookup never found the client it had just made.
2. `syncVendusClient` (onDocumentWritten on `families/{id}`) wrote the new `vendusClientId` back to the same
   doc whenever it differed. That re-fired the trigger → new client → new id → another write → loop.
3. Families WITH a NIF escape: Vendus rejects the duplicate NIF and the fallback re-links by NIF. Families
   WITHOUT a NIF loop until something crashes. **Until this hotfix is deployed, any NIF-less, profileComplete
   family saving their profile on prod can start it again.**
4. `billing.ts` (`issueVendusInvoice`, family with no `vendusClientId`) also calls `createOrUpdateClient`. For
   NIF-less families it created a ref-less client each time, and its `vendusClientId` write re-fires
   `syncVendusClient`, so it could start the loop too.

**Fix.** Three independent layers, each one enough to stop the loop on its own:
- `vendus.ts`: `createOrUpdateClient` always sends `external_reference: "family:<id>"` on create, so the next
  lookup finds it. Fixes the billing.ts path too. (Superseded by `hotfix/vendus-drop-external-ref`, see the
  update above: no ref any more, keyed by `vendusClientId`.)
- `syncVendusClient.ts`: returns early unless the doc is new or a field it sends changed (`profileComplete`,
  `nif`, `primaryContact.name/email/phone`). Its own `vendusClientId` write-back no longer calls Vendus. The
  check is `vendusClientFieldsChanged` in `vendusClientLogic.ts`.
- `vendusClientCap.ts`: every `createClient` first reserves a slot in
  `_apps/arcoiris/rateLimits/vendusClientCreate_{YYYY-MM-DD}` (UTC day, in a transaction). Cap **50/day**
  (`DAILY_VENDUS_CLIENT_CREATE_CAP`). Over the cap, or if the counter can't be written, it logs
  `console.error` "[Vendus] daily client-creation cap reached" and throws without calling Vendus. Same pattern
  as the invoice-PDF cap. No rules change: `rateLimits` has no client rule, so it's server-only.
- Tests: `vendusClientLogic.test.ts` (9) and `vendus.test.ts` (5, fetch mocked). `functions` build passes,
  155/155 tests pass. No Vendus calls and no prod access were made.

**What to expect after the deploy.**
- NIF-less families whose current Vendus client has no ref (Ana Bento, thaise.ps07, any others) get **one**
  more client, this time with the ref, the next time a synced field changes (or at their first invoice if they
  have no `vendusClientId`). Their `vendusClientId` moves to it and stays put after that.
- A family whose trigger sync failed isn't retried until a synced field changes. Invoicing still creates or
  links the client when `vendusClientId` is missing, same as before.
- If the cap is ever hit: the trigger logs and gives up (non-fatal). An invoice for a family with no
  `vendusClientId` fails with `invoiceError`, and "Tentar faturar novamente" works the next UTC day.
- Not verifiable without a Vendus call: that `POST /clients/` stores `external_reference`. The existing
  duplicate-NIF path already relies on it via PATCH, and the other two layers stop the loop regardless.
  Read-only check after the next new family: `GET /clients/?external_reference=family:<id>` returns 1 client.
  (Obsolete once `hotfix/vendus-drop-external-ref` is deployed: new clients get no ref.)

**Deploy.** A hotfix PR into `main` doesn't deploy when opened. It deploys on merge, and Renato merges. No
manual steps after (no new function, no new callable, no IAM).
⚠️ The post-merge "Sync staging with main" job will probably fail, as it did after #66 and #74: `staging` is
ahead of `main`, so it can't fast-forward, and opening the sync PR fails with "GitHub Actions is not permitted
to create or approve pull requests" (a repo setting). Merge `main` into `staging` by hand, or turn that setting
on. The 2026-10-05 section below now matches staging's text word for word, so that merge shouldn't conflict
here. A later `staging` → `main` PR deploys its merge ref, which still includes this fix.

**Open follow-ups (not in this PR):**
- **(a) Clean up the ~10,900+ junk clients in Vendus** (~9,995 "Ana Bento" + 904 "thaise.ps07"). Vendus's list
  API can't page past 10,000, so real clients that sort alphabetically after "Ana Bento" can't currently be
  reached via list. Separate, deliberate task.
- **(b) Dangling `vendusClientId`s.** Family `qgQTaxxSpsUJl5bVpVR5` (thaise.ps07) and Ana Bento's family each
  point at one arbitrary duplicate. Decide which client to keep (or let (a) delete them all and the next sync
  make a fresh one with the ref), then fix the family docs to match.
- ~~**(c) Live Vendus key in `.claude/settings.local.json`.**~~ **Done 2026-10-17.** Rules removed: every allow
  rule with the key inline (34 rules, incl. document/client POST/PATCH/DELETE), the prod Easypay `notification`
  calls, `Bash(gcloud secrets *)` and an old prod `backfill.js` run. Rotating the key isn't needed (Renato,
  2026-10-17).

## Where things stand (2026-10-01, end of session)

- **Shipped to prod today:** release #62 (payment retry, Easypay sandbox on dev, email composer, portal
  `userId` fix #60, "Descarregar fatura" #61), plus email hotfixes #63/#64. Email works again.
  `claimfamilybyemail`, `getinvoicepdf`, `resetstuckpayment` got `allUsers` invoker by hand.
- **Not confirmed:** whether the prod `userId` backfill for the empty-portal families (below) ever ran.
  #60 fixes it going forward only. Check before assuming those parents can see their data.
- **Prod data check, 2026-10-01 evening (read-only REST snapshot, deleted after):**
  - **userId backfill DID run.** Only mismatches left are the 2 owner-less families (Anabela Gonçalves
    `GdTXkg9zO0lM93zRVSSE`, palexandra@sapo.pt `dJVtUfA3oDiCJsU2B7LF`) — expected; `claimFamilyByEmail`
    fixes them on first login.
  - ✅ **Sandra Abreu — done (2026-10-02):** duplicate gone, real family `nnBmdqT7MEL3tNeTQqbM` fully linked;
    she knows to log in with smpabreu@hotmail.com (gmail login would create a new empty family).
  - **Maria Clara — relinked 2026-10-02 (Renato ran the PATCH; both subs now in family `LhptHMtIfnl2pjr9ETgv`,
    `childId: ""`).** She hasn't started yet → Renato to set her study sub to **Pendente** (no email; Oct–Aug
    bills auto-cancel). When she starts: "Dados da criança" → Guardar FIRST (creates the child so the €60 fee
    bills), then **Ativo** (emails "Inscrição aprovada", revives the bills). Original finding: **NOT BILLED.** Study sub `Y0E8cYlZ3P0y1csUphCP` (confirmed, from 2026-10-01, €120) and
    cancelled `etKDNsgJGkJHnWHIT9il` point to missing family `H4hFhb2GcFVV0IGEH5Gs` and missing child
    `fOtkoEpZCSU3kVBO8Cra`. Elisa Félix's family is `LhptHMtIfnl2pjr9ETgv` (no NIF/Vendus client yet).
    UI can't relink (both ids set → not "não vinculado"). Fix: Renato runs a reviewed REST PATCH setting
    `familyId=LhptHMtIfnl2pjr9ETgv`, `childId=""` on both, then Admin → Elisa Félix → Maria Clara →
    ✏️ Dados da criança → Guardar. **Open: bill Sept 14–30 retroactively?** (never billed).
  - **Afonso Santos:** confirmed no child record (transport `childId` missing, study `""`), no €60 fee.
    Fix: Admin → Anabela Gonçalves → Afonso Santos → ✏️ Dados da criança → Guardar; fee lands on the
    pending Sept bill.
  - ✅ **Empty families:** Gil Figueiredo and "ooooooooo"/Leonardo Marques **deleted by Renato 2026-10-02**; Anabela Marques has
    nothing; Ana Coelho, Ana Bento, Miriam Inácio signed up but never enrolled; Geral ArcoIris is staff.
  - ✅ Maria Manon Oct = €117.60 confirmed (2026-10-02). **Afonso Santos's "Dados da criança" still to do** —
    after #70 reaches prod (no address needed then).
- **Child `homeAddress` removed from forms (2026-10-01, Renato):** duplicated the family billingAddress,
  insurance doesn't need it, transport has per-trip pickup/dropoff. Handed to a kidclub-feature agent,
  branch `agent/kidclub-child-address`, PR → staging. Existing data kept.
- **Billing fixes, later the same day:**
  - **#66 (hotfix, in prod):** recompute started at the current month, so from Oct 1 every change to an unpaid
    September bill was ignored. Now unpaid earlier months are recomputed too (update only, never created,
    left as-is if a subscription on them is no longer active). Days of a paid/invoiced/processing month are
    locked (server refuses, admin calendar read-only). Verified: Ana Braga's Sept €156 → €108 (10 absences).
  - **#67 (old pricing, deployed to prod via #68, #68 open/unmerged at time of writing):** the engine bills
    per-trip (marginal multi-trip/sibling) but cards, `monthlyFee` and the 2026-10-01 email showed the flat
    model; 5 subs were billed €94.37/month more than shown. Renato's call: grandfather. Subs created before
    2026-10-01 (Lisbon) are billed flat (gross − summed `appliedDiscounts`) until school-year end; new subs use
    per-trip. Per-sub admin switch "🔒 Tarifário antigo / Tarifário novo" (`legacyPricing`) on the card.
    "Recalcular tudo" was run after (25 families, 274 updated). **Confirm Maria Manon Oct = €117.60**; if not,
    run "Recalcular tudo" again (it may have run before #68's deploy finished), then merge #68.
- **Next small tasks (Renato, 2026-10-01):**
  - ✅ **PR #71 → staging (`agent/kidclub-financial-summary`), in test on dev:** summary amounts from bill
    lines, Faturado/Recebido per month, per-model discount simulation, card shows the billed amount on
    new-pricing subs. 2026-10-02 rework (Renato): filters on top, totals right below; new "Receita:
    Recebido / Previsto" toggles drive every total; "Ano letivo" sums all billed months with costs × months. Original spec:
    **Financial Summary must account for both pricing models.** `FinancialSummaryPage.tsx` sums each sub's
    stored `monthlyFee`/`monthlyPrice`, which is the flat figure — wrong for new-pricing subs with multi-trip
    or sibling. Take each sub's standard monthly amount from its billing line instead (current or next pending
    month: `amount + absenceCreditAmount` = net before absences, which the engine computes with the right model;
    fall back to `monthlyFee` only when there's no bill). Also add, per month: **Faturado** (sum of that
    month's bill totals, after absences, incl. fees) and **Recebido** (bills `paid`/`invoiced`). Read-only.
    The "Simulação de descontos" scenario would need the same per-model treatment.
  - ✅ **PR open → staging (`agent/kidclub-maintenance-buttons`):** maintenance buttons moved to a
    "Manutenção" panel at the top of Gestão de Dados (`/admin/data-management`, Renato's pick 2026-10-02).
    Original: **Move the two maintenance buttons off the billing page** into a "Manutenção" section. "Recalcular tudo" (`backfillBillingSchedules`) stays: needed after
    price/rule changes or billing fixes. "Gerar ocorrências" (`backfillReservationEvents`) is repair-only now:
    events regenerate automatically on every subscription write.
  - Low priority: transport `schedule[]` entries have no `direction` (0 of 23 active subs), so line items and
    events say "both" for single-trip days. Amounts are unaffected (gross counts schedule entries); only labels.
  - ✅ (same PR) The subscription card's price for **new-pricing** subs now comes from the bill line.
- **Next feature:** refunds + credit notes → `HANDOFF-refund-credit-note.md` (Mary Pratas's case, since fixed by hand).
- **Infra, whenever:** `infra/gcp/terraform/HANDOFF-terraform-cleanup.md` (for the `infra-terraform` agent).
- **Parked for later (Renato, 2026-10-01):** Vendus sandbox approach, which driver/electricity costs are
  real, pricing model (GO-LIVE §4), re-enabling card/Multibanco (needs an Easypay POS).

## 🟡 Prod bug (2026-10-05): duplicate Vendus invoices for one EasyPay payment — FIXED in prod, credit notes pending

**Symptom.** One EasyPay payment produced two real Fatura-Recibo in Vendus. Prod logs: 8 extra invoices
since 2026-09-18, latest 2026-10-05 (e.g. Sandra Abreu, billing `nnBmdqT7MEL3tNeTQqbM_2026-10` →
FR 01P2026/209 and /210, "marking paid" logged twice 7ms apart).
**Cause.** EasyPay sends two webhook calls per payment, concurrently. `easypayWebhook` did read → check
status → separate `update(status: "paid")`, and `createVendusInvoiceForBilling` did read → check
`invoiced` → Vendus POST; both calls passed both checks. Same race on the "paid + invoiceError → retry" branch.
**Fix — live in prod:** PR #74 (`hotfix/vendus-duplicate-invoices`), merged 2026-10-07 08:27 UTC; the merge
deploy succeeded (the run shows "failed" only because the sync-staging step can't open PRs — see root
CLAUDE.md). Branch + worktree removed. **Not yet exercised by a real payment** — no EasyPay payment had
arrived as of 2026-10-07 evening; after the next one, check `easypaywebhook` logs for exactly one
"[Vendus] invoice created" per billing id (the second call should log "already processed"). What changed:
- webhook decides + marks paid in a `db.runTransaction`; only the call that performed the transition invoices;
- `createVendusInvoiceForBilling` claims the bill atomically (`invoiceClaimedAt`, transaction) before any
  Vendus call; a Vendus error releases the claim together with `invoiceError`; success clears it with
  `status: "invoiced"`. A stale claim (run died after Vendus succeeded) is never auto-expired — it blocks
  retries; `retryVendusInvoice` (admin) clears it as the explicit override.
**Known gaps (not regressions):** a Vendus network error/5xx after the document was actually issued releases
the claim, so a later retry could still duplicate; a run that dies mid-invoice leaves the bill `paid` with no
invoice and no `invoiceError` (only the admin retry recovers it, nothing flags it).

**Data cleanup — Renato, in Vendus, PENDING as of 2026-10-07:** one credit note per extra invoice, full
amount, €997.80 total. Credit the "extra" one; Firestore's billing record points to the "keep" one. Full log
history (back to 2026-09-12, the first prod invoice) shows no other duplicates. Customers paid once — no refunds.

| Client | Vendus client | Credit | Vendus doc | Issued | Amount | Keep |
|---|---|---|---|---|---|---|
| Sandra Marisa Pereira Abreu | 368953853 | FR 01P2026/209 | 379211541 | 2026-09-29 | €240.00 | /210 |
| Duarte Maia | 376574443 | FR 01P2026/211 | 379565659 | 2026-09-30 | €216.00 | /212 |
| family `RIaPxo4Kdi5MsLNz44CF` (no billingName) | 287409030 | FR 01P2026/214 | 379881465 | 2026-10-01 | €48.00 | /215 |
| Sónia Pires | 377843902 | FR 01P2026/219 | 380058714 | 2026-10-02 | €84.00 | /220 |
| Joana Gomes | 360819064 | FR 01P2026/223 | 380170246 | 2026-10-02 | €60.00 | /224 |
| Andreia Lobo | 373973794 | FR 01P2026/228 | 380764142 | 2026-10-04 | €123.00 | /229 |
| Ana Amaral | 371056105 | FR 01P2026/231 | 380889590 | 2026-10-04 | €118.80 | /232 |
| Cláudia Sofia Mateus Faustino | 291428847 | FR 01P2026/234 | 381086533 | 2026-10-05 | €108.00 | /235 |

## 🔴 Prod bug (2026-09-29): parents see an empty portal — docs linked by familyId but not userId

**Symptom.** Real parents log in and see no children, subscriptions or bills (and can't pay), while
admin impersonation shows everything. **Cause:** the client pages and the Firestore rules match on
`userId`, impersonation queries by `familyId`. Docs got a familyId with no/empty userId via:
1. admin linking (SubscriptionsAdminPage: status-change auto-link, "Vincular", child details form)
   set `familyId` without `userId`;
2. `billing.ts` copied `userId` from whichever subscription triggered the write (or from
   `ReservationEvent.changedBy`), and never corrected it on recompute; the payment callables
   check `billing.userId`, so affected parents can't pay either;
3. `getOrCreateFamily` looked families up by uid only, so a parent logging in with another account,
   or whose family was created owner-less by `identity.mjs`, silently got a new empty duplicate family.

**Read-only prod audit (2026-09-29), families affected:**
- **Sandra Abreu** — logged in with a second (gmail) account, got an empty duplicate family (same
  NIF/Vendus client); Bernardo's transport sub + 3 billing months hidden. The code fix does NOT
  handle this case (her original family is owned by her other uid) — needs a data fix/decision.
- **maria joão mariano** — everything hidden.
- **Maria Teresa Azevedo** — all billing hidden.
- **Mary Pratas** — Manuel Oliveira's study sub hidden.
- **3 owner-less migration families** (Anabela Gonçalves, sofia_valdeira@hotmail.com,
  palexandra@sapo.pt) — would get an empty duplicate on first login; with this PR they claim
  their family instead.
- **Maria Clara** — study sub points to a non-existent family `H4hFhb2GcFVV0IGEH5Gs`, so likely
  **not billed at all**. ⚠️ Needs Renato's decision (relink to the right family, or recreate it).

**Data:** a human-approved `userId` backfill script for prod is being run separately (not in this PR).

**Code fix:** branch `agent/kidclub-family-userid-link`, PR → `staging`:
- billing `userId` now always comes from `families/{id}.primaryContact.userId`, on create and on
  every recompute/backfill update (self-heals `""` on recomputable, i.e. pending/auto-cancelled,
  records; paid/invoiced ones are not touched by recompute);
- admin link paths set `userId` from the family owner whenever they set a non-empty `familyId`;
- new callable `claimFamilyByEmail` (Admin SDK): on a login with no uid-owned family, links owner-less
  families with the caller's **verified** email and backfills `userId` on their children/subs/billing;
  a new family is only created when nothing is claimable. No Firestore rule changes.
- ⚠️ **Prod deploy step:** `claimFamilyByEmail` is a NEW callable — per "Deploy lessons" #2 the CI SA
  can't grant `run.invoker`, so after the prod deploy add `allUsers` → `roles/run.invoker` by hand
  (check dev too). Until then the client fails open to the old create-a-family behaviour.
- Also noticed, not fixed: `setPaymentMethod` looks families up by top-level `userId` (the field is
  `primaryContact.userId`), so it would always throw "Family not found"; no client calls it today.

## ✅ LIVE IN PROD SINCE 2026-09-27 — read this section first

The event-sourced billing rewrite, the September reconciliation and the price changes
are **live on kidclub.pt**. Everything further down this file under "Before go-live" is
history: useful for the *why*, not the current state.

**From now on prod is the source of truth for everything.** Dev was the source of truth for
subscription content only for the one-time promotion. Renato has already changed prod
directly since then (Maria Vicente's 15% "Aluno do ano anterior", re-added in admin), so
**never re-run `promote-subscriptions.mjs`**: it would overwrite live changes with stale dev data.

### What happened at the cutover (2026-09-27, ~21:48–23:05 UTC)

| Step | Result |
|---|---|
| Full prod backup | `gs://rainbow-prod-2454b-exports/golive-2026-09-27-pre-cutover`, 624 docs. **This is the rollback point.** |
| App emails paused | `settings/globals.emailsEnabled=false`. Suppressed only the two Brito "Inscrição aprovada" emails. Back on at the end. |
| Code (#46, staging→main) | Rules, indexes, functions and hosting all deployed. The first attempt failed; see "Deploy lessons" below. |
| `identity.mjs --apply` | 24 writes: 5 duplicate children merged (retired, not deleted), 3 families created (Afonso, Lourenço, Camila), Leonor linked |
| `normalize-emails.mjs --apply` | 2 writes (Leonor: email lowercased, linked to her mother's prod uid) |
| `migrate.mjs --only dates / events / absences` | 7 endDates cleared, 4,785 + 80 events, 52 absences carried. **Step `billing-status` deliberately skipped**: it would have re-opened 24 cancelled bills for two families whose subs are all cancelled (Renato Lopes/Diniz, João Lopes). |
| `promote-subscriptions.mjs --apply` | 31 subs updated from dev, 5 prod-only subs deleted (filhas da tatiana ×2, Filho do Rui, Filhas da Catarina, test). Re-run afterwards: 0 diffs. |
| Audits | Both price audits: 0 mismatches on 36 subs. All 6 paid/invoiced bills unchanged, compared field-by-field with the pre-deploy state. |

**Monthly total after go-live:** €3,196.80 (transport 2,260.80 + study 936.00), then €3,160.80
after Renato re-added Maria Vicente's 15%. Fixed costs are still €3,400–3,650. **Still a loss.**
The pricing question in GO-LIVE.md §4 is deferred, not solved.

**The rule that governed the promotion** (Renato, 2026-09-24/27, recorded for the audit trail):
- **Dev wins** on every subscription field it has: prices, discounts, `discountOverrides`, status, dates.
- **Prod keeps:**
  - identity (familyId, childId, userId, contact fields);
  - `enrollmentFeeBilled`, because it points at billing records and those never travel;
  - any field dev lacked.
- **Paid and invoiced bills** are never touched.
- **Only fees actually paid** in prod count as paid. Everyone else is charged the €35 + €25 on their next bill.

### ⚠️ What went wrong, and how it was fixed

**31 recorded absences dropped off bills mid-migration.** This is the gate-1 hazard below,
and it did happen. The identity and endDate writes ran under the *new* code before the absence
step. That made the billing triggers rebuild four families' September bills, and the rebuild
drops the old `excludedDates`. The four families: Manel Oliveira, Diogo + Bernardo Mogo, José Eduardo.
- **Recovered with Firestore's 1-hour point-in-time read.** A `runQuery` with `readTime` =
  pre-deploy (21:55Z) returned the original 75 absence dates. Now: 44.
- **Of the 31 missing:**
  - 16 had already been carried as events;
  - 3 were Sundays (unmatchable);
  - **12 (all Mogo, 1–10 Sep) were restored by hand** as `CANCELLED`/`staff`/"migrated from excludedDate".
- **Julia Brito's 22 Sep absence** was also recorded by hand. She was `pending` at migration time, so no events existed yet.
- **Lesson for any future data migration:** snapshot every source the migration reads
  *before* the new code deploys, or read it via `readTime`. The 1-hour window is real and short.

**29 historical absences were not migrated, deliberately.** They're on cancelled subs, or on days the
child isn't served (the pre-eb905ed off-by-one). None can reach the ≥3 credit threshold.
The list is in the `migrate.mjs` output. Re-run the dry run to see it.

### Deploy lessons (fix before the next functions change)

1. **The deploy aborts if a function was removed from the source.** `setBillingLineItemExcludedDays`
   (the old "Dias sem serviço" day-picker) had to be deleted by hand:
   `gcloud functions delete … --region europe-west3`. The next removed function will fail the
   same way. Either delete it by hand first, or add `--force` to the CI functions deploy.
2. **The CI service account can't set `run.invoker` on a NEW callable in prod.** The deploy creates
   the function but leaves it uncallable. `setReservationEventStatus` and
   `backfillReservationEvents` were fixed by hand (`allUsers` → `roles/run.invoker`, same as
   every other callable). **Fix properly:** give the CI SA `run.services.setIamPolicy`
   (e.g. `roles/run.admin` scoped, or a custom role) in `infra/gcp/terraform/iam.tf`.
3. **A PR merged while commits are still being pushed strands the later commits.** It happened
   with #47 → #48. Open a new PR for follow-up work instead of pushing to a PR's branch.

### Shipped the same night (#44, #47, #48 → prod via #46/#49)

- **Parents see the final price only.** No discount chips, strikethrough or "discounted" colouring on any client page.
  The admin schedule picker keeps the full breakdown (`showDiscountBreakdown`).
- **Pagamentos is one list** in month order, earliest first. Each month has a tag: Em atraso / Por pagar /
  A aguardar pagamento / Pago. The tabs are gone.
- **Months must be paid in order**, enforced in the MB WAY, Multibanco and card payment functions
  (`assertEarlierMonthsPaid`): "As mensalidades são pagas por ordem…". Only `pending`
  blocks; `processing` and `failed` don't. Party and camp payments are exempt.
  **Consequence:** a family whose September bill is wrong can't pay October until it's fixed.

### ✅ Live: one admin page for families + subscriptions (#52, in prod via #55 on 2026-09-28)

Famílias and Inscrições are merged into **one page** at `/admin/subscriptions` ("Famílias e
inscrições"); `/admin/families` redirects there. Built 2026-09-28 from
`HANDOFF-admin-families-subscriptions.md`, with Renato's design: no tabs, one list, tags, grouping,
search over every field, editing in a family side panel. Merged and **live in prod**. Renato used it in prod to fix Mafalda's NIF and retry
her invoice (worked), and to delete Carla Silva's duplicate family records.

What it does:
- **List:** one row per subscription. Chips filter by status (default: Pendentes + Ativas), service,
  and "needs attention" flags (ação do cliente, aguarda encarregado, erro de fatura, NIF inválido,
  por pagar, não vinculado, rever mensalidade, sem rota, possível duplicado). Grouping: família
  (default), criança, escola, serviço, estado, none. Pending and client-action rows sort first.
  "Mostrar famílias sem inscrições" adds families and unclaimed children with no subscription.
- **Side panel** (`?family=<familyId or email>` in the URL; the Transport Planner's `?highlight=` still
  works): guardian contact + **NIF + billing address** (NIF checksum-validated), bills with
  **invoice errors + "Tentar faturar novamente"** (`retryVendusInvoice`), each child with their
  subscriptions (status, discounts, schedule edit, history), and **"👁 Ver como cliente"**.
- Status changes now say what they set off (approval/rejection email, close-out, billing) before
  writing; cancel asks for an optional reason (it goes into the rejection email).
- Parent pages (A minha conta, first-login profile setup) now reject a NIF that fails the checksum.
- **Bug fixed on the way:** the old page never read `discountOverrides`, so "Repor automático" never
  showed after a reload and toggling one auto discount wiped the other overrides.
- **"Eliminar família"** is back (panel footer), with a confirmation listing every document it deletes.
  Paid, invoiced and in-flight bills are kept, as are the login account, the Vendus client and past events.
- **Round 2 fixes (Renato's first look):** "em atraso" counts only bills past their due date (bills exist
  for the whole year ahead, so the first version flagged everyone). "Confirmado — ativar" shows only on
  *pending* subs. A parent accepting a change to an active sub is now a quiet "encarregado confirmou" tag,
  and parent pages no longer raise the admin flag for it.
- **Open question:** NIF check "via Vendus". Our integration has no validate endpoint, and Vendus rejected
  Mafalda's NIF on the same checksum we now check client-side. Proposed instead: the same checksum
  server-side in functions, before any Vendus call. Waiting for Renato.

Code: `src/pages/admin/subscriptions/` — `useAdminData` (reads), `useSubscriptionActions` (writes),
`listModel.ts` (search/filters/grouping, pure), `FamilyPanel`, `FamilyContactForm`, `FamilyBills`,
`SubscriptionCard`. Typecheck: 11 errors (baseline 13, minus 2 that lived in the deleted Famílias page).

**Can't be verified on dev:** the Vendus side. `syncVendusClient` skips `kidclub-dev`, and real Vendus
calls are blocked from dev, so the retry button will fail there with the guard's error. Dev can only
show that the form writes the right fields and that errors display. **Next step:** Renato tests on
the dev preview → merge → `staging`→`main` → in prod, fix Mafalda's NIF in her panel and click retry
on `JlqSRknVxyzaJfYP2WiM_2026-09`.

### 🟡 In review: Faturas page dropped, "Descarregar fatura" in Pagamentos (2026-09-29)

Branch `agent/kidclub-invoice-download`, PR → `staging`. Why: a parent saw "no billing" because the
dashboard's finance tile opened **Faturas**, which read the legacy `invoices` collection (empty for
every family). Renato's call: drop Faturas; each invoiced month in **Pagamentos** gets a download link.
- **Client:** `InvoiceListPage`/`InvoiceDetailPage` deleted, sidebar link gone, dashboard tile now
  "Pagamentos"; `/client/invoices/*` redirects to `/client/payments`. The `invoices` collection and
  its rules are untouched (admin DataManagementPage still lists it).
- **New callable `getInvoicePdf({ billingId })`** (`functions/src/kidclub/invoicePdf.ts`): access =
  bill's `userId`, family `primaryContact.userId`, or owner/rainbowAdmin (impersonation). Fetches
  `GET /documents/{vendusId}.pdf` from Vendus (documented in the v1.1 spec), single attempt, 15s
  timeout, no retry. **Cached** in Firestore `_apps/arcoiris/invoicePdfs/{vendusId}` (Bytes, server-only,
  no rule matches it) so each invoice hits Vendus once ever. **Cap:** 100 Vendus PDF fetches/day
  across all users, counted in `_apps/arcoiris/rateLimits/invoicePdf_{YYYY-MM-DD}`
  (`DAILY_VENDUS_PDF_CAP` in `invoicePdfLogic.ts`). No provider-side cap exists for Vendus reads.
- **Can't be verified on dev:** real Vendus calls are blocked outside prod (external guard; Vendus
  has no sandbox flag), so the button will show "Não foi possível obter a fatura" there. To see the
  UI path end-to-end on dev, seed an `invoicePdfs/{vendusId}` doc by hand for a dev bill.
- ⚠️ **Prod deploy step:** new callable → after the prod deploy, `allUsers` → `roles/run.invoker`
  on `getinvoicepdf` by hand (Deploy lessons #2); same on dev if the button errors with a 403.
  Then test once in prod on a real invoiced month (first click = 1 live Vendus read).

### 🔴 Open — in priority order

**Next session: `HANDOFF-payments-email-whatsapp.md`** (same folder). It covers items 0 and 1 below, a
WhatsApp proposal, and the duplicate-family race fix.

**In flight (2026-09-28, late): payment retry + billing sandbox.**
- **PR #57** `agent/kidclub-payment-retry` → `staging`: `failed` bills are payable again and block later months.
  The webhook also matches earlier attempts (`previousEasypayIds`), so a late payment is recorded, and a
  payment on an already-paid bill is flagged (`duplicatePaymentEasypayIds`, red warning in the family panel).
  Adds the admin "Repor para pendente" (`resetStuckPayment`) for `processing` bills. Multibanco/card are
  refused server-side. Test steps are in the PR body. **Renato: test on dev, then merge.**
- **`agent/billing-sandbox`** (pushed, **no PR yet**, stacked on #57): `EASYPAY_SANDBOX=true` for
  kidclub-dev via `functions/.env.kidclub-dev`, and `externalGuard` lets dev reach Easypay only with that flag
  (and refuses the flag on prod). Open its PR into `staging` **after #57 merges**: both deploy functions to
  the shared kidclub-dev, so opening it earlier makes one overwrite the other or fail its deploy.
- **Dev's `EASYPAY_ACCOUNT_ID`/`EASYPAY_API_KEY` secrets now hold the Easypay sandbox account's keys**
  (version 2; version 1 = live keys copied from prod). Disable version 1 once dev has redeployed with
  version 2. The sandbox's notification URL points at dev's `easypayWebhook`.
- **Vendus sandbox: waiting on Renato.** Choose between a separate Vendus account for dev (recommended; the
  product/payment-method IDs in `vendus.ts` would then become settings per project) and the same account
  with `mode: "tests"` forced on every document. Until then, Vendus stays blocked on dev.
- Not done, follow-up: the Easypay webhook doesn't verify its caller.
- Next after that: prod audit (read-only) of bills that are `failed` or have been `processing` for more
  than a day, then workstream 2 (email).

0. **Payments are MB WAY only (hotfix PR #53, `hotfix/mbway-only` → `main`, 2026-09-28).** Card fails at Easypay
   with "does not have a POS associated": no card terminal is configured in the Easypay account (an
   Easypay setting, not our code). Multibanco is hidden with it. To restore both: fix the Easypay
   account, then re-add the two buttons in `PaymentsPage.tsx`.
   **Still open (needs a functions change, not done):**
   - A payment that fails or expires (e.g. an MB WAY request not approved in time) leaves the bill
     `failed`. The page shows no pay button for it, and `initiate*Payment` only accepts `pending`, so
     that month and every later one are stuck until someone resets it by hand in Firestore.
   - A card or Multibanco attempt left `processing` has no way back for the parent.
   - Fix: make `failed` payable (page + `initiateMbwayPayment`), count `failed` as unpaid in
     `assertEarlierMonthsPaid`, and refuse Multibanco/card server-side while they're off.
   - What happened: Marisa Sofia's September (`8pPhu4JCvGUrpBxsaOeY_2026-09`) was stuck `processing` on
     a dead card link. Renato reset it to `pending` by hand, removing `easypayId`/`paymentLink`.
   - **Duplicate family records on first login** (race in `getOrCreateFamily`): found on Carla Silva
     (cssilva09@hotmail.com, 3 records). Renato deleted the prod duplicates and fixed her name on
     2026-09-28. The code fix isn't done; see the handoff.

**Email composer (branch `agent/kidclub-email-composer`, pushed, no PR yet, 2026-09-28).** Replaces the old
Email Center (`/admin/email-center`, now "Emails"). Tabs:
- **Compor**: TipTap editor with variables as tags (click or drag from the palette). Subject line takes `{{key}}`.
  Variables: guardian (name, email, phone, billing address, NIF), children (names, school, year, home address),
  subscriptions (services, monthly total), payments (overdue amount/months, next bill). Audience: the families
  page's chips (status, service, overdue / invoice error / invalid NIF / waiting on parent) plus school and
  search. **One email per family.** Child and subscription variables use only the subscriptions that matched.
  Before sending you get a preview for any recipient, "Enviar teste para mim", and a warning about empty
  variables. Saved templates live in `emailTemplates`. Max 200 recipients per send.
- **Histórico**: each campaign, the latest attempt per family with its status, the exact email as sent,
  "Reenviar" (one, or every failed), "Ignorar", and "Duplicar" (back to the composer with current data).
- Sender: a new **24h cap of 300** actually-sent emails in `SendEmailFromOutbox.ts`.
- **Merge order** (every PR into `staging` does a full functions deploy to the shared kidclub-dev): #57 first,
  then rebase this branch on `staging` and open its PR, then `agent/billing-sandbox`.
- **Sending itself is still broken in prod** (item 1). Nothing reaches parents until that's fixed, and the
  ~116 stale failures get marked `skipped` before re-enabling. Gmail stays blocked on dev, so on dev the outbox
  docs (`_apps/arcoiris/emailOutbox`) show exactly what would be sent.

1. ~~App email broken since 2026-08-01~~ **FIXED and verified 2026-10-01.**
   - Cause: on 2026-07-28 a manual `gcloud secrets create` batch filled prod's `SA_CLIENT_EMAIL`/`SA_PRIVATE_KEY`
     with the old project's account (`gmail-sender-dev@rainbow-78314`, project gone) → `invalid_grant`.
   - #63: keyless delegation. IAM signs the JWT as `GMAIL_SENDER_SA` (`functions/.env.<projectId>`; prod =
     `gmail-sender-prod`). Renato granted the compute SA `serviceAccountTokenCreator` on it by hand.
   - #64: the first campaign OOM-killed the sender (256 MiB, many emails per instance) and left emails stuck
     in `processing`. Now 512 MiB, `concurrency: 1`; Histórico allows "Reenviar" on emails stuck > 10 min.
   - The "welcome to the new portal" campaign went out 2026-10-01; stuck ones were resent after checking
     Gmail Sent. The 116 pre-fix failures were left as-is (on-create trigger, not resendable by campaign).
   - **Still to do (Terraform session):** codify the TokenCreator binding; give the prod CI SA
     `roles/run.admin` so new callables stop failing the deploy at "set invoker" (hit on #62); drop
     `SA_CLIENT_EMAIL`/`SA_PRIVATE_KEY` from `secrets.tf`/`functions.tf`, then delete them and the 3 old
     `gmail-sender-prod` keys; change `.firebaserc` `default` away from the dead `rainbow-78314`.
2. ~~Mafalda Raposo Duarte's missing invoice~~ **Done 2026-09-28:** NIF fixed and invoice retried from the new admin page.
3. ~~Edson's study room~~ **Resolved:** prod already has the right value (Renato, 2026-09-28).
4. **Afonso Santos has no `children` record** (in prod or dev), so his €60 enrollment fee is never
   charged, because the fee is keyed by child. Create the child in admin and link both subs.
   In the new admin page: his family → "✏️ Dados da criança" → Guardar creates the record and links both subs.
5. ~~Mary Pratas' mis-paid period~~ **Fixed in Firestore 2026-10-17, no credit note (Renato's call).** She paid
   the 2027-08 bill (€142.80, FR 01P2026/195, 2026-09-18) instead of 2026-09 (€186), so the pay-in-order rule
   blocked October onward. One atomic commit (preconditioned on both docs' updateTime): `Nk7GmFSkSm7zzLYdMD66_2026-09`
   → `invoiced`, carrying that payment + invoice, lines/total = what FR/195 invoiced (€40.80 study + €102
   transport, retitled Setembro 2026), the original €186 breakdown kept in its `correction` field; the
   **€43.20 difference was waived** (Renato). `_2027-08` → `pending`, payment/invoice fields removed, a
   `correction` note left; its lines were copied from 2027-07 (€120) until the next recompute. Verified after:
   October 2026 (€120) is her first payable month. Vendus untouched: FR/195 still says "Período: Agosto 2027",
   accepted as is. Also checked: her 15% "Aluno do ano anterior" (added on prod 2026-09-08) is on neither sub
   any more, probably lost in the go-live promotion; Renato's call 2026-10-17 was to leave it off for now.
   **Same day, 10:27 Lisbon: her first October MB WAY attempt was refused on her side** (EasyPay
   "Operação recusada ao Utilizador", bill → `failed`). Her later "Pagar agora" clicks never reached the server:
   the page read bills once and still showed October as processing. Workaround: reopen Pagamentos. Code fix:
   hotfix PR #102 (`hotfix/kidclub-payments-live`), payments page listens to bills live: **merged and deployed
   to prod 2026-10-17 10:29 UTC, staging synced automatically.** ✅ **She paid October at 10:31 UTC**
   (FR 01P2026/248, one invoice: EasyPay's second webhook call logged "already processed", #74's claim working).
   **Mary Pratas is fully resolved.**
6. **Cláudia Faustino has a second, empty family** (`KGkcDjgI54iKGblEQRmo`, fmsc812@gmail.com).
   She'd see nothing if she logged in with that email. In the new admin page: tick "Mostrar famílias sem
   inscrições", open it, "Eliminar família".
7. **Cost inputs differ between projects:** prod has driver €1,400 / electricity €200, dev has €1,200 / €150.
   Renato to say which is real. This decides whether the loss is €417 or ~€670/month.
8. **Pricing/discount decision (GO-LIVE.md §4):** still open. Note that the billing engine is already marginal;
   only the stored `monthlyFee`/simulator are flat.

---

## Before go-live (2026-09-23) — historical

**Dev is migrated and validated. Prod is untouched and still on the old model.**

PRs #32, #33, #34 and #35 are **merged to `staging`** (87 commits ahead of `main`), so
everything below is live on `kidclub-dev`. Branch new work off `origin/staging` and PR back
into `staging` — advice further down this file about branching off `main` predates the
event-sourcing rewrite and is wrong for this effort.

| | State |
|---|---|
| Event-sourcing rewrite (Phases 0/1/3, decisions 8–11) | ✅ merged, on dev |
| Phase 1 — dev wiped and reimported from prod | ✅ done 2026-09-23 |
| Phase 2 — migration applied to dev | ✅ 25 identity + 7 date + 4,742 writes |
| Phase 3 — reconciliation report | ✅ reproduces every reference figure |
| Phase 4 — dev validation | 🟡 **in progress — Renato testing** |
| Phase 5 — prod cutover | ⛔ not started, and gated (see below) |
| Phase 6 — final audit | ⛔ not started |

### What is verified, and how

- **The four reference figures reproduce exactly** on dev: Carolina €182.40, José Eduardo
  €165.12, Maria Manon €130.56, Mogo €210.00 — deltas summing to **+€53.28/month**.
- **Every month bills €2,892.96**, August 2027 included. That is flat pricing plus decision 10
  working. ⚠️ The old **€2,134.56** August estimate is **superseded** — it predates decision 6
  (three restored subscriptions, +€281.28) and decision 18 (the cliff is 7 subs, not 6).
- **The parent write path works, tested end to end against dev** (2026-09-23), over the Auth
  REST API rather than a browser, since the dev site is not externally reachable:
  parent cancels own occurrence → **200**, stored `changedByRole: "parent"`; parent touches
  another family → **403**; parent reads another family's events → **403** by `firestore.rules`.
  Script: `scripts/kidclub-migration/parent-path-test.mjs` — re-run it whenever auth,
  `firestore.rules` or the callable changes; it would have caught the original
  `primaryContact.userId` blocker before prod.
- **Invoiced records are provably frozen** — the 5 September records still carry their original
  prod `updatedAt` of 2026-09-20/22, untouched by the 2026-09-23 run.
- **What is NOT verified: the UI in a browser.** Rendering, layout and density are unproven.

### 🔴 Before Phase 5 — three gates

1. **Sequencing: migrate prod FIRST, correct statuses AFTER.** Flipping Francisco and Julia
   Brito to `active` in dev **destroyed** Julia's recorded absence: `onTransportBillingSync`
   recomputed September's record and rebuilt the line item without its `excludedDates`. After
   migration those absences live in `reservationEvents`, which a billing recompute cannot
   reach — so this hazard exists **only before** the migration runs. Dev is migrated, so status
   corrections there are now safe; **prod is not**.
2. **Both Britos are still `pending` in prod.** `migrate.mjs` only generates for `active`
   transport subs, so a prod run today skips them both.
3. **Decision 16's route needs a second look** — see its caveat below. Dev now holds a synthetic
   QA family, a test Auth account and test mutations.

`migrate.mjs` **refuses `--apply` against prod outright**, with no override flag. Enabling it is
a deliberate reviewed change, not a flag added in passing.

### Tooling

| Path | What |
|---|---|
| `scripts/kidclub-migration/migrate.mjs` | Phase 2 migration. Dry run by default, dev only |
| `scripts/kidclub-migration/identity.mjs` | identity consolidation, `--apply` implemented |
| `scripts/kidclub-migration/reconcile-report.mjs` | read-only reconciliation, any project |
| `scripts/kidclub-migration/seed-test-family.mjs` | the QA family, re-runnable after a wipe |
| `scripts/kidclub-migration/set-test-absences.mjs` | absences either side of the ≥3 threshold |
| `scripts/kidclub-migration/parent-path-test.mjs` | parent auth end-to-end, no browser needed |
| `scripts/kidclub-migration/DEV-WIPE-RUNBOOK.md` | wipe + import, scoped to `_apps/arcoiris` |
| `scripts/kidclub-migration/PHASE4-TEST-PLAN.md` | validation checklist incl. prod checks |
| `scripts/kidclub-migration/MANUAL-TEST-STEPS.md` | click-by-click manual script |
| `apps/noisyphocus/kidclub/CALENDAR-VIEWS.md` | the two calendar refactors |

### Test access (dev)

`parent-test@kidclub.pt` — **no roles**, a true parent; password set at seed time, reset from
the Firebase console if lost. It owns `TEST-FAMILY-QA` (Ana, Bruno, Carla), which carries
sibling + school + multi-trip + manual discounts, a mid-October start for decision 8, and
absences deliberately at 2 and 3 to sit either side of the credit threshold.

⚠️ **All five human dev accounts are staff** (`owner`/`rainbowAdmin`), and
`setReservationEventStatus` checks staff before the family check — which is why a roleless
account had to be created, and why impersonation cannot stand in for the parent path.

---

## The migration plan (decisions and findings)

Produced from a read-only analysis of live prod (21 active transport subs, 13 active study
subs, 228 billing records, 0 `reservationEvents`, 13 `eventModifications`) plus an offline
simulation. **Eighteen decisions** are settled with Renato — **do not re-litigate them.**

### Decisions (settled 2026-09-22)

| # | Decision | Consequence |
|---|---|---|
| 1 | **Flat monthly price is retained.** Gross stays `scheduleLen × rate × activeWeeksInPattern`, NOT a sum of occurrences. | No month-to-month variance, no July half-month, no €0 August. Events drive absences and logistics only — never gross. |
| 2 | **Two legs on one day is real** (genuine pickup + dropoff), not duplicated data. | No bill change from this on its own; gross already counted both legs. |
| 3 | **Absence credit uses the notional rate**: `net ÷ (legs × 4)`. | Credit per absence is constant every month, consistent with a flat price. Carolina ≈ €7.60/absence. |
| 4 | **Migrate historical absences**: 75 `excludedDates` + 13 `eventModifications` → `CANCELLED` events. | No recorded absence is lost. Note the rule underneath them changes: <3 credits nothing, ≥3 credits all, uncapped. |
| 5 | **Invoiced periods frozen**, plus a divergence report. | The 5 invoiced records are never recomputed. Where the new model disagrees with an issued fiscal document (e.g. Sept: system €200.64 vs invoiced €169.20), it is reported, not silently corrected. |
| 6 | **All 35 auto-cancelled billing records → `pending`.** Default to `pending` wherever ambiguous. | Renato cancels individually in the app afterwards. Restores billing for José Miguel Duarte (~€113/mo) and Edson (~€72/mo), whose subs are active but records cancelled. |
| 7 | **Orphan subscriptions get real family records.** | A parent never logging in does not mean no family. Minimal `families/{id}` created from `contactEmail`; the *account* link (`primaryContact.userId`) arrives on first login. |
| 9 | **An automatic discount an admin has toggled is applied once, never twice.** `manualDiscountPctFor` keys on the rule's `trigger`, not on the `appliedBy` label. | Admins can freely toggle auto discounts; the label records who touched the row, not a second concession. |
| 11 | **An admin toggle overrules the automatic discount**, in both directions, as a flat percentage. | New `discountOverrides` field; the structural calculation is suppressed for an overridden rule. |
| 10 | **A billable period is decided by the contract, not by the event count.** August bills the flat price despite having no occurrences; subscriptions are cancelled manually. | `endDate` becomes a money field — see the Phase 3 section for the inconsistent prod values. |
| 8 | **No pro-rating. Boundary months adjust via the absence credit.** (settled 2026-09-22, after flat pricing exposed the gap) | A subscription starting or ending mid-month bills the full month; the days not served are written as system `CANCELLED` events so the existing >=3-absence credit pro-rates it. No new pricing concept. See "Boundary months" below. |

### Boundary months — how decision 8 actually works

Renato's instruction: "we have the absent days functionality... so we can bill the entire
month and use that functionality to adjust either on the first or the last."

The arithmetic works (start on the 15th of a 20-occurrence month -> 10 days marked absent ->
credit = 10 x net/20 = half the month), but the mechanism could not fire as the code stood:

- **End boundary:** `voidFutureEvents()` marks everything from today forward `VOIDED`,
  including the rest of the current month. `VOIDED` deliberately does not count as an
  absence, and `setReservationEventStatus` throws `failed-precondition` on a `VOIDED` event
  — so nobody, staff or parent, can mark those days absent.
- **Start boundary:** the `startDate` clamp means pre-start days generate no events at all,
  so there is nothing to count.

Resolution being implemented: **boundary months generate the full schedule pattern**, with
out-of-contract occurrences written as `CANCELLED` / `changedByRole: "system"` and a `reason`
of `"before subscription start"` or `"after subscription end"`. Whole months outside the
contract still generate nothing (-> EUR 0). `VOIDED` keeps its meaning for whole future
months after a cancellation.

Two accepted consequences: system-generated boundary absences count toward the same
3-absence threshold as real ones (correct — they are all days not served); and if fewer
than 3 out-of-contract days fall in the month, the threshold is not met and the month bills
full (a ~2-day rounding, deliberately not special-cased).

### 🔴 Phase 2 sequencing rule — do identity and date repairs BEFORE generating events

`regenerateFutureEvents()` voids all future events and recreates them as `EXPECTED`, so any
subscription write that changes `schedule`/`days`/`weekPattern`/`startDate`/`endDate`/`status`
**silently wipes every future parent-recorded absence on that subscription.** Verified
against the trigger condition, not assumed.

A `familyId`-only write does **not** trigger this (the trigger's `scheduleChanged` check
does not include `familyId`), so the orphan-subscription backfill is safe. **Populating
`startDate`/`endDate` is not** — and 19 of 21 active transport subs lack both. So: all
identity and date repairs run before event generation, never after.

### Implementation progress (2026-09-22)

Integration branch **`agent/eventsourcing-integration`** (off `staging`): both completed
agent branches merged cleanly, **84 tests passing, typecheck clean**.

- `agent/reservation-events-auth` — parent auth now reads `primaryContact.userId` (with
  top-level `userId` fallback) plus a `familyId`-falsy guard, since `.doc("")` throws rather
  than returning a not-found snapshot; `coerceEndDate` generalised to
  `coerceDate(raw, "start"|"end")` and a `startDate` clamp that can only move the window
  later; missing-`familyId` guard in both pure generators; `reservationEvents` read rule
  scoped to staff or the owning family.
- `agent/flat-gross-reconciliation` — flat gross, notional absence credit
  (`net / (legs x 4)`), and `returningStudent` vs manual discount made mutually exclusive via
  `max()` rather than summing (closes a latent 30% stack). All four reference figures
  reproduce exactly: Carolina EUR 182.40, Jose Eduardo EUR 165.12, Maria Manon EUR 130.56,
  Mogo EUR 210.00 — the Mogo figure confirmed against prod (Diogo carries the 15%
  "Aluno do ano anterior", 5 legs each).
- `scripts/kidclub-migration/identity.mjs` — dry-run identity consolidation. Against prod:
  25 document writes, 2 automatic merges, 5 families to create, 1 sub linking to an existing
  family (Leonor Lago — her family DOES exist, via `primaryContact.email`), 3 children with
  no `children` record at all.

- `agent/boundary-month-prorating` — decision 8 implemented and merged into the integration
  branch. **104 tests passing, typecheck clean, none of the 84 existing tests needed editing.**
  Worked examples (October 2026, Mon-Fri study, EUR 6/occurrence, no discounts; 22 real
  occurrences, 20 notional): start Oct 15 -> 10 system absences -> credit EUR 60 -> **pays
  EUR 60.00**, half the month. `endDate` Oct 15 -> 11 system absences -> **EUR 54.00**.
  Status flipped to `cancelled` on Oct 15 -> 12 -> **EUR 48.00** (the 1-day difference is
  deliberate: an explicit `endDate` means "last served day", a cancellation means "not served
  from today"). November onward stays `VOIDED` -> EUR 0. Degenerate start on Oct 30 floors at
  EUR 0, never negative.
- **It also fixed the regeneration-wipes-absences bug** (slightly beyond the brief, flagged by
  the agent): `regenerateFutureEvents` now uses `splitRegenerationWrites()`, so a
  `parent`/`staff`-recorded absence still present in the new pattern survives regeneration
  untouched; only human-recorded events the new schedule no longer contains are voided.
  Cleanly separable if it should land on its own reviewed branch — it is
  `splitRegenerationWrites` plus ~12 lines, in commit `dbbc907`.

**Known issues surfaced, not yet addressed:**
- **`backfillReservationEvents` is additive only.** `ensureEventsExist` creates missing
  occurrences and never rewrites an existing one, so pre-start `EXPECTED` events already
  written by an earlier run will NOT be flipped to system-CANCELLED by a backfill click. The
  Phase 2 migration script must repair those explicitly.
- **Boundary pro-rating is stepped, not continuous** — the >=3-absence gate means 1-2
  out-of-contract days credit nothing. For a late *cancellation* that is correct (the month
  was used); for a late *start* the floor at EUR 0 covers it. Recorded so it is not mistaken
  for a bug.
- **Crediting at the notional rate makes the split slightly family-favourable**: starting on
  the 15th pays 50% while receiving 12/22 ~ 55% of the days. Inherent to decision 3, not
  fixable without touching gross.
- **UI renders a system boundary day as an ordinary cancelled day** — functionally honest, but
  unlabelled. One for the Phase 0b UI session, styled off `reason`.
- `resolveGenerationStart` is now dead except in its own tests (superseded by
  `resolveGenerationWindowStart`); left exported with a pointer comment, worth deleting later.
- Prices are no longer frozen at generation time: gross reads the live config rate, while
  `ReservationEvent.basePriceCents` is frozen at creation. A mid-year rate change would
  reprice old unpaid periods. Phase 3's report must compare against `basePriceCents` so a
  reprice shows as an explicit divergence.
- "No events -> EUR 0" is now the only thing between a failed generation and a EUR 0 invoice
  for an active subscription. Phase 3 needs an explicit "active subscription with zero events
  in a billable period" warning.
- `eslint` is dead in `functions/` on `staging` — `eslint.config.js` uses ESM `import` but is
  loaded as CJS. Pre-existing, unrelated, but lint is not running there at all.
- ~~The Mafalda duplicate merge~~ **DONE** — run by Renato 2026-09-22 19:22 UTC. Verified in
  prod: `children/G1XkEDBciLr7k2Hk9eRa` now `status: merged`, `mergedInto:
  6DdwHVG0WFr975wMYyBC`. Retired, not deleted, so it remains reversible.

### ✅ DONE — Phase 1 dev wipe and import (executed 2026-09-23)

> Executed via `gcloud firestore bulk-delete` (the firebase CLI's credentials had expired and
> its reauth is interactive). 11,440 documents across 12 collection IDs; `users` verified intact
> at 49 docs. The open question below about `users` is answered: it **is** shared, and was not
> wiped. Runbook with both methods and their caveats:
> `scripts/kidclub-migration/DEV-WIPE-RUNBOOK.md`. Kept for the reasoning.


Renato's instruction: wipe dev completely first, then import prod, so the migration is proved
against real data with no pre-existing dev records polluting the result. `gcloud firestore
import` **merges**, it does not replace, so without an explicit delete the old dev docs
survive alongside the imported ones — exactly the pollution this is meant to avoid.

**⚠️ Do NOT run `firestore:delete --all-collections` on `kidclub-dev`.** Per the root
CLAUDE.md, KidClub and FinHub share the single `(default)` database in each project. A
blanket wipe destroys `finances_entities/**` (FinHub dev) as well. Scope the delete to
KidClub's own root: `_apps/arcoiris/**`.

Open question before running it: the top-level `users` collection is NOT under
`_apps/arcoiris` (`billing.ts` reads `db.collection("users")` directly) and may be shared
with FinHub. Confirm whether it is KidClub-only before including it in the wipe.

**Firebase Auth is not touched by a Firestore wipe**, and Auth UIDs are per-project, so the
imported `primaryContact.userId` values will be prod UIDs that match no dev account. To
exercise the newly-fixed parent path on dev, pick a test family after the import and set its
`primaryContact.userId` to a real `kidclub-dev` Auth UID. Without that step the parent-side
validation cannot run at all — which is the whole point of the auth fix.

Also re-enter dev's own `config/transportation` values after the import
(`driverMonthlyCost` / `electricityMonthlyCost`), which the import overwrites with prod's doc.

### ✅ RESOLVED — Phase 4 parent-path hazard (was: cannot validate with renato343@gmail.com)

> **Resolved 2026-09-23** by creating `parent-test@kidclub.pt` with no `users` doc and therefore
> no roles. The hazard was also **wider than described below**: not just `renato343`, but **all
> five** dev Auth accounts are staff. Impersonation cannot substitute — it is an admin feature,
> and the staff check returns before the family check is ever reached. Kept for the reasoning.


Renato: dev needs only two logins, `renato343@gmail.com` (used as the parent/personal
account) and `admin@kidclub.pt`; everyone else is reached by impersonation.

**But `renato343@gmail.com` holds `owner: true, rainbowAdmin: true, finhubAdmin: true` in
dev's `users` collection.** `setReservationEventStatus` checks staff FIRST:

```js
const isStaff = !!(roles.owner || roles.rainbowAdmin);
if (!isStaff) { /* the primaryContact.userId family check */ }
```

So logging in as renato343 takes the **staff** branch and never reaches the parent
authorization we just fixed. Validating with that account would appear to pass while proving
nothing. Impersonation has the same problem if it keeps the admin's own uid.

To actually exercise the fix, temporarily clear the roles on
`users/DXMww3tno5Z6yYY01dv5Yq3bptf2` while testing the parent flow, then restore them.
Do not skip this — it is the difference between validating the fix and validating the staff
bypass. **Renato approved this 2026-09-22** ("it's ok to remove the permissions on my
personal email to test"), and confirmed dev must NOT be opened to outside parents — so the
parent path is validated by de-privileging renato343 rather than by inviting a real family in.

**dev Auth accounts (5, verified 2026-09-22):**

| email | dev uid |
|---|---|
| admin@kidclub.pt | `BY4uhnhFEfZI7ymADbT3wggFI4k2` |
| renato343@gmail.com | `DXMww3tno5Z6yYY01dv5Yq3bptf2` |
| noisysource@gmail.com | `Y1oGutoJsTdd6ZpcqEk100TI5Nr1` |
| domotics-bridge@kidclub.pt | `lekp4l20Q2d8GQtJvQ2KLI28uZJ3` |
| beritogabriel@hotmail.com | `zAAnp9JEQHTDM3vFyWy6JWUIXk52` |

**dev `users` collection holds 49 docs but only 5 dev Auth accounts exist** — 44 are prod
UIDs carried in by the earlier prod->dev import and match no dev login. `renato343@gmail.com`
and `noisysource@gmail.com` each appear twice (once under their dev uid, once under a prod
one). So `users` is safe to wipe and recreate with just the two needed docs.
`domotics-bridge@kidclub.pt` has **no** `users` doc at all, so wiping the collection does not
affect the Pi bridge (it is scoped by rules, not by a roles doc) — verify before relying on
that.

### 🔧 Finishing the schoolName mirror removal — ordered, do NOT reorder

The subscription-level `schoolName` copy is a mirror of `children/{childId}.schoolName`. It
has drifted in prod (5 of 10 dual-service children store two different values; 2 of them hold
street addresses), and it decides the 20% Colegio Bissaya Barreto **transport** discount, so
every step here is a money step. Two of the four steps are done. The order matters: deleting
the mirror before every reader has moved silently drops the discount for anyone whose child
record has no school.

1. **DONE** — `billing.ts` reads the child record via `fetchChildRecords()`, combined with
   `resolveSchoolName()`.
2. **DONE** — the UI resolves from `children`/`families.primaryContact` via
   `src/lib/personalData.ts` (PR #31, merged to `staging` as `afca32e`).
3. **DONE (2026-09-22)** — `discountRecalc.ts` now resolves schoolName from the child record
   through `resolveSchoolName()` imported from `reconciliation.ts` (one contract, not a second
   copy). A new `fetchChildSchoolNames()` reads the family's children by document reference
   rather than a chunked `documentId() in [...]` query — a family holds a handful of children
   and a ref get cannot silently drop ids past the 30-value `in` limit. **Re-measured against
   prod first: still 0 of 21 active transport subs change their Bissaya match**, so no fee
   moves. 109 tests green, typecheck clean.
4. **TODO, only after 3** — remove the mirror *write* (the admin-save path in
   `SubscriptionsAdminPage` that rewrites `subscription.schoolName` from the child's value),
   then drop the field. Once no reader depends on it the drift becomes structurally
   impossible instead of merely hidden.

**Do not skip `resolveSchoolName`'s per-field semantics at step 3.** `ClaimSubscriptionsPage`
validates only firstName/lastName/dateOfBirth and writes `schoolName: f.schoolName.trim() ||
null`, so a parent claiming a subscription can create a child record with no school while the
subscription gains a `childId`. Keyed on the record rather than the field, that subscription
would switch to reading a child that has no school and lose its 20% silently. Blank and
whitespace-only must count as absent too — `??` alone lets `""` through.

**Other readers of the denormalized copies** (not money, but they pin the fields in place):
`billing.ts` line-item titles use `sub.childName`; `notifications.ts:139,169` uses
`after.contactEmail`/`after.email` to pick the notification recipient. Neither blocks the
`schoolName` work, but both need moving before `childName`/`contactEmail` can be dropped.

### schoolName ownership — resolved (2026-09-22)

A parallel branch (`agent/subscription-personal-data`) moved the KidClub UI to resolve
personal data from `children/{childId}` and `families/{familyId}.primaryContact`, but could
not delete the subscription-level `schoolName` mirror because three backend consumers still
read it.

**Measured before changing anything: 0 of 21 active transport subscriptions change their 20%
Bissaya match when schoolName is sourced from the child record instead of the subscription.**
So this is a correction of source with no fee movement.

Done on the integration branch: `billing.ts` now reads schoolName from the child document
(`fetchChildrenBirthDates` became `fetchChildRecords`, same query, no extra reads), falling
back to the subscription copy only while the Phase 0 `childId` backfill is outstanding — 4
active transport subs still have no `childId`, and none of them match the rule either way.

**Still reading the mirror, blocking its deletion:** `discountRecalc.ts:148,180` (the
`auto_school` rule), `billing.ts` line-item titles (`sub.childName`), and
`notifications.ts:139,169` (`contactEmail`). The mirror can only be dropped once
`discountRecalc.ts` is moved too — that is owned by neither branch and needs doing
deliberately.

**Known side effect, already flagged by that branch:** saving a subscription in the admin page
rewrites its schoolName mirror from the child's value. For the subs storing a street address
that is a correction, not a regression — and per the measurement above it moves no fee today.

### Phase 3 — report written, two findings found AND FIXED (2026-09-22)

`scripts/kidclub-migration/reconcile-report.mjs`, run read-only against prod, initially
disagreed with the 2026-09-20 baseline on two of the four reference families and on August.
Both disagreements were real. **Both are now fixed, and the report reproduces the baseline
exactly: Carolina EUR 182.40, José Eduardo EUR 165.12, Maria Manon EUR 130.56, Mogo
EUR 210.00, 10 of 17 families unchanged, +EUR 53.28/month.** 118 tests green, typecheck clean.

**Decision 9 (settled 2026-09-22): an automatic discount an admin has toggled is applied
once, never twice.** `manualDiscountPctFor()` counted any `appliedBy: "admin"` entry as a
manual concession whatever the rule's trigger, while `reconcileService()` recomputes
multi-trip/sibling/school structurally — so an auto rule an admin had ticked landed twice.
`SubscriptionsAdminPage.toggleManualDiscount()` stamps `appliedBy: "admin"` on whichever rule
was clicked, including an automatic one, so the label records *who last touched the row*, not
what kind of discount it is. Two live subscriptions were in that state (Carolina, Maria
Manon) and would each have taken 30% instead of 20% **at cutover** — prod runs the old code,
which simply sums the percentages once, so nothing was ever mischarged. Now keyed on
`trigger`. Report flag (e) still lists the mislabelled rows.

**Decision 10 (settled 2026-09-22): a billable period is decided by the CONTRACT, not by the
event count.** `runsThisPeriod = events.length > 0` silently zeroed August: generation stops
at `config/schoolCalendar.yearEndDate` (2027-07-15), so August 2027 produced no occurrences
for anyone and 22 active subscriptions with existing billing records computed EUR 0 —
EUR 1,800 in one month, against decision 1's explicit "no EUR 0 August". Now
`sub.coversPeriod && !allVoided`, via the new pure `contractCoversPeriod()`. A month with no
school days is still a month of the 12-month spread; a subscription stops billing because it
ended or was cancelled. **"All occurrences VOIDED" is kept as a separate EUR 0** — that is
positive evidence the subscription was already over, unlike an empty list.

Renato's accompanying instruction: **next August, subscriptions are cancelled manually** when
a parent or admin decides, rather than lapsing automatically at the school year end.

**⚠️ Consequence — `endDate` is now a money field, and prod's values are inconsistent.**
Under the old rule `endDate` barely mattered; it now decides whether August bills. Of 34
active subscriptions, **18 have no `endDate` at all** (open-ended -> bill August), while the
16 that do split three ways: `2027-07-30` (6 subs -> **EUR 0 in August**, flagged as (a)),
`2027-09-07`, and `2027-09-18`. Those six are the difference between the August total billing
EUR 2,134.56 and EUR 1,621.44. If the intent is that everyone bills August and is then
cancelled by hand, **those `2027-07-30` endDates need clearing** — that is a Phase 2 data
repair nobody has scheduled yet, and it is not covered by the identity script.

**Moved for a reason:** `buildReconciliationConfig()` and `manualDiscountPctFor()` now live in
`reconciliation.ts`, not `billing.ts`. They are pure and they decide money, and the report
script had its own copy of `manualDiscountPctFor` — which kept the double-count alive in the
report for a run *after* `billing.ts` had been fixed. One copy, imported by both.

### The report itself

`node scripts/kidclub-migration/reconcile-report.mjs [--period 2026-10] [--changed-only] [--json out.json]`

**Read-only by construction, not just by convention**: there is no `--apply`, and the
firebase-admin handed to the imported production code is a stub whose Firestore proxy throws
on any use, so the script cannot write to any project even by mistake. Prod is read via
`gcloud auth print-access-token` against the REST API, same as `identity.mjs`.

It **compiles and calls the real `reconciliation.ts` and `reservationEvents.ts`** out of
`functions/src` rather than reimplementing the money math — a second implementation would
only prove it agrees with itself, and would drift (as the `manualDiscountPctFor` copy did).
Because prod holds zero `reservationEvents`, it simulates the events Phase 2 would write
(same window/bounds rules as `ensureEventsExist`), overlays any events that do exist (so it
stays correct on dev after an import), and overlays decision 4's historical absences: 75
`excludedDates` + 13 `eventModifications`. The `eventModifications` timestamps are converted
in **Europe/Lisbon**, not by slicing the ISO string — `2026-09-24T23:00:00Z` is the 25th here,
the same off-by-one commit `eb905ed` fixed in the admin calendar, and a wrong day that still
lands in the month is invisible in a total.

Flags against prod today: **(a)** 6 subs with an August billing record their contract does not
cover; **(b)** frozen `basePriceCents` vs the live rate — dormant until Phase 2 creates events,
and says so rather than reporting a false "none"; **(c)** 4 invoiced periods that diverge,
reported and never recomputed, per decision 5; **(d)** 11 active subs with no `familyId`;
**(e)** the 2 mislabelled auto discounts.

### Decision 11 — an admin toggle overrules the automatic discount (settled 2026-09-22)

Renato: "if the admin triggers it off then it is not supposed to be applied; if he puts it
back on the discount is applied, overruling the automatic." Implemented, 9 new tests.

**New field `discountOverrides: Record<ruleId, boolean>`** on both subscription models —
`true` force on, `false` force off, absent = no opinion. It has to be separate from
`appliedDiscounts`, because the absence of an entry there is ambiguous ("the rule did not
match" vs "an admin turned it off") and `discountRecalc` rewrites that array from the rules
on every schedule change, so an admin's "off" could not have survived.

**An overridden rule is applied as a FLAT percentage and its structural calculation is
suppressed — in both directions.** Renato chose this over "pretend the rule matched": it is
uniform across all three auto rules, and it is what the old system did, so it matches what
the admin already sees. The marginal multi-trip and ranked sibling calculations have no
meaning once an admin has overruled them, and applying both would be the same double-count
decision 9 just removed.

- multi-trip forced on -> flat 10% in the institutional tier, marginal calculation skipped
- sibling forced on -> flat 10%, even for the child ranked #1; forced off -> no sibling
  discount, but the subscription still takes part in the ranking (removing it would change
  which sibling counts as child #1)
- school forced on -> 20% with no name match; forced off -> 0 even when the name matches
- overrides stack with the school discount rather than replacing it

Wired through `discountRecalc` (which now preserves overrides instead of clobbering them,
and retriggers on an override change) and through `SubscriptionsAdminPage` — both the
row-level toggle, which already read as an override in the UI copy ("substitui a deteção
automática"), and the create form's discount picker, whose `Map<ruleId, boolean>` was already
exactly this shape and simply was not being saved. **Zero prod subscriptions carry overrides
today**, so this changes nobody's bill until an admin uses it; the Oct baseline is unmoved at
+EUR 53.28/month.

**"Repor automático" button** (row-level, shown only when a subscription actually carries
overrides): drops every override and lets the automatic rules decide again. It writes *only*
the override field — `discountRecalc` owns recomputing `appliedDiscounts` and the fee, and is
the only place that counts siblings across both collections, so recomputing in the row would
mean a second, worse copy of that logic. Manual concessions ("Aluno do ano anterior") are
deliberately kept: they were never automatic. Because the recalculation is a backend trigger,
the button waits before reloading — reloading immediately shows the pre-reset fee and reads
as "the button did nothing" on a money screen.

Kidclub app typecheck: **13 errors before and after — the pre-existing baseline, zero new.**

### Decisions 12-15 — Phase 2 sequencing (settled 2026-09-22)

| # | Decision | Consequence |
|---|---|---|
| 12 | **Prod is NOT repaired first.** Snapshot prod as-is into dev; `identity.mjs --apply` runs against **dev only**. | Prod stays untouched until Phase 5. Dev first tests the unrepaired shape — 11 subs with no `familyId` generate **no events at all**, so that is the first thing the migration has to fix. The same 25 writes are rehearsed in dev and redone in prod later; accepted. |
| 13 | **Historical absences ARE written for the invoiced September periods**, while the billing records stay frozen. | The event log is complete and matches reality; the 5 fiscal documents are never recomputed. Flag (c) keeps reporting the difference, per decision 5. |
| 14 | **Phase 2 clears the 6 `endDate: 2027-07-30` values** so all 22 subscriptions bill August 2027. | Cancellation becomes purely manual, consistent with decision 10. ⚠️ Writing `endDate` triggers `regenerateFutureEvents`, so this MUST happen in the date-repair step **before** event generation — see the Phase 2 sequencing rule. |
| 15 | **The next agent writes the Phase 2 script only.** No dev wipe, no import, no deploy. | Renato reviews the dry run before anything executes. The wipe runbook is written down, not run. |

### ✅ Phase 1 + Phase 2 COMPLETE ON DEV — validated (2026-09-23)

Dev was wiped, reimported from prod, repaired and migrated. **Prod is untouched** — the only
prod operation all session was a read-only export. Everything below is verified, not assumed.

| Step | Result |
|---|---|
| Dev backup | `gs://kidclub-dev-exports/pre-wipe-20260923-0000`, 4,925,447 bytes |
| Dev KidClub delete | 11,440 docs, 12 collection IDs. Scope pre- and post-verified; **shared `users` untouched at 49 docs** |
| Prod export → dev import | 458,973 bytes, `SUCCESSFUL`. Dev then mirrored prod exactly: 13 study + 21 transport, 228 billing, **0** events, 11 orphans |
| `identity.mjs --apply` | **25 writes** — 5 families created, 2 child merges, familyId links. Matches the recorded plan exactly |
| `migrate.mjs --only dates --apply` | **7 writes**. `endDate` cleared on both storage shapes, every other field intact (inspected) |
| `migrate.mjs --apply` | **4,742 writes** — events, absences, billing status |

**Verification — the four reference figures reproduce exactly:** Carolina €182.40, José Eduardo
€165.12, Maria Manon €130.56, Mogo €210.00, and their deltas sum to **+€53.28/month**
(14.40 + 13.92 + 12.96 + 12.00).

**Flags all clean:** (a) zero silent €0 periods, (b) zero reprice divergences, (c) 4 invoiced
divergences *reported not corrected*, exactly as decision 5 requires, (d) **zero** subscriptions
without a familyId. **The invoiced guard provably held** — the frozen records still read
`status: invoiced` carrying their original prod `updatedAt` of 2026-09-20/22, untouched by the
2026-09-23 run.

#### 🔴 August 2027 is €2,892.96, NOT the €2,134.56 the plan predicted — the plan's number was stale

Investigated rather than accepted. **€2,134.56 is superseded**, for two reasons that both
postdate it:

- **Decision 6** restores three subscriptions that the estimate had billing nothing: José Miguel
  Duarte €113.28, Maria Clara €96.00, Edson €72.00 — **+€281.28**.
- **Decision 18** — the cliff is 7 subscriptions, not 6. The estimate was built from the string
  match that missed all 4 study subs, so their August revenue was still counted as €0.

The result is right, and here is the check that settles it: **every month across the whole
horizon now computes exactly €2,892.96** — Oct 2026, Nov 2026, Jan, Jun, Jul and Aug 2027, all
identical. That is precisely what decisions 1 and 10 require (flat monthly price; a billable
period is decided by the contract, not the event count), including for August and the second
half of July 2027, which hold **zero events** because `yearEndDate` is 2027-07-15. A month with
no school days still bills its share of the 12-month spread.

Treat €2,892.96/month as the new reference figure; €2,134.56 should not be quoted again.

#### Still open on dev, deliberately

- **3 children have no `children` record** (Afonso Santos, Camila Felix, Laura Baptista) and one
  (`Cn5TOmtPauRVnn6cC1jY`, Matilde Lopes) resolves to no family. `identity.mjs` reports and skips
  them rather than inventing records. Does not block anything — generation needs `familyId`, not
  `childId`.
- **31 historical absences were not migrated**, each classified: a cancelled/pending subscription
  (expected), or a weekend/unserved weekday, which is the pre-`eb905ed` off-by-one. Not migrated
  by guessing a corrected date.
- **Post-import fixes from the runbook are NOT done**: dev's `driverMonthlyCost` /
  `electricityMonthlyCost` were overwritten by prod's config, and no family points at a real
  `kidclub-dev` Auth UID yet — so **the parent path still cannot be exercised on dev**. That is
  Phase 4's prerequisite, and `renato343@gmail.com` cannot serve for it (it holds `owner`/
  `rainbowAdmin`, and `setReservationEventStatus` checks staff first).

#### Phase 4 setup — DONE (2026-09-23): a synthetic QA family, not a borrowed real one

**The auth hazard was wider than recorded.** STATUS said `renato343@gmail.com` could not
validate the parent path. In fact **all 5 dev Auth accounts are staff** —
`admin@kidclub.pt`, `noisysource@gmail.com` and `renato343@gmail.com` hold owner +
rainbowAdmin, `beritogabriel@hotmail.com` holds rainbowAdmin, `domotics-bridge@kidclub.pt` is a
service account. `setReservationEventStatus` checks `roles.owner || roles.rainbowAdmin` before
the family check, so none of them could exercise the parent path at all.

- **`parent-test@kidclub.pt`**, UID `M1Hp6oQo6yUaGBLCszouR5o0Heq2`, **no `users` doc and so no
  roles** — a pure parent. Dev only. Password set at creation, deliberately not recorded here;
  reset from the Firebase console if lost.
- Inês Pinto's family was briefly pointed at it and has been **restored** to its original prod
  UID `OB22dXJO1hZj6qke8WExkKKkXEV2` (verified). No real family is borrowed any more.

**`scripts/kidclub-migration/seed-test-family.mjs`** — creates `TEST-FAMILY-QA`, re-runnable
after any dev wipe, dev-only with no override flag. Renato's call, and the right one: a
purpose-built family beats borrowing a real one and remembering to put it back.

Every document carries **`isTestData: true` AND a `TEST-` id prefix**. One is queryable, the
other is visible in a console listing and in an export's filenames. This is the control that
makes decision 16 survivable — synthetic data is exactly what must not reach prod, and
"we'll remember to exclude it" is not a control.

| Subscription | Exercises | October result |
|---|---|---|
| `TEST-SUB-ST-ANA` | rank-1 child — **no** sibling discount | €48.00, 0 absences |
| `TEST-SUB-ST-BRUNO` | sibling + manual "Aluno do ano anterior" 15% | €22.95, **3 absences → €13.77 credit** |
| `TEST-SUB-TR-ANA` | marginal multi-trip + school 20% | €92.16, **2 absences → €0 credit** |
| `TEST-SUB-TR-BRUNO` | multi-trip + sibling + school | €65.66 |
| `TEST-SUB-TR-CARLA` | **decision 8 boundary** — starts Oct 15 | €17.28, 4 system absences → €17.28 credit |

**The threshold boundary is one click away**: Ana's transport sits at 2 absences with no credit.
Marking a third must switch the credit on. `set-test-absences.mjs` seeds and `--reset`s these,
scoped to a single period — absences split across two months are two sub-threshold months, not
one qualifying one.

**Verified live, not asserted:** the deployed triggers generated all 297 events by themselves on
subscription create, sibling ranking puts Ana at full price and Bruno at a discount, multi-trip
credits **€4.80 = only the second leg of each two-leg day** (marginal, not flat), and decision 8
pro-rates Carla's boundary month through system-CANCELLED pre-start days.

#### 🔴 Finding (2026-09-23) — a status change DESTROYS that period's recorded absences

Renato corrected Francisco and Julia Brito from `pending` to `active` in dev
(`cz7N6U8qsO20Zvo2wBEM`, `MFsSlj2IN7rAI98k0FyK`) — `active` is the true status. Two consequences
came out of it, both real:

1. **Julia's recorded absence was wiped.** She carried `excludedDates: ['2026-09-22']` on
   September's billing record. The status write fired `onTransportBillingSync`, which recomputed
   the record and rebuilt the line item **without** it. Prod still holds the value, so nothing
   was lost permanently; dev was repaired by regenerating the back-dated events and re-marking
   2026-09-22 CANCELLED on both legs with the migration's own provenance.
2. **`regenerateFutureEvents` only generates from today forward**, so activating the subs left
   September 1–22 with no occurrences at all. Re-running `migrate.mjs --apply` created the
   missing 99 events (its window opens at the earliest billing period, not the current month).

> **Sequencing rule for prod: migrate FIRST, then correct statuses.** The migration converts
> `excludedDates` into `reservationEvents`, which a billing recompute cannot touch. Correcting a
> status before migrating destroys exactly the history the migration exists to preserve.

**Prod still has both subs as `pending`** and must be corrected there too — but only *after* the
prod migration, per the rule above. Because `migrate.mjs` generates only for `active` transport
subs, a prod run today would skip both Britos entirely.

#### Next step — `scripts/kidclub-migration/PHASE4-TEST-PLAN.md`

A ticklist covering the parent path and its authorisation boundary, the ≥3-absence threshold in
both directions, the marginal discount model, the real migrated figures, the frozen invoiced
records, and read-only prod divergence checks. Written for someone with no context.

Phase 4 — dev validation: set one family's `primaryContact.userId` to a real dev Auth UID, then
click through the four cancellation paths and a family with school discount + siblings + 3
absences. Then Phase 5, whose route is decision 16 below — **and read its caveat first.**

### Decision 16 — Phase 5 route: import dev into prod (Renato, 2026-09-23)

Renato settled the open Phase 5 question: **import dev's repaired data into prod**, on the basis
that parents logging into dev is not a requirement.

⚠️ **Recorded with a caveat, because the stated reason addresses a different risk than the real
one.** The hazard is not parents logging into *dev*. It is that importing dev→prod **overwrites
prod's `primaryContact.userId` values with dev's**, and dev's are `kidclub-dev` Auth UIDs that
match no prod account — so the import would break parent login **in prod, for real customers**,
along with anything else a dev test mutated in the meantime. Re-examine before the cutover, not
at it. Does not block Phase 2 either way.

### Decision 17 — `yearEndDate: 2027-07-15` is correct (Renato, 2026-09-23)

Confirmed intentional, not a typo. Events stop mid-July 2027 while billing runs through August
2027 — that is decision 10 working as designed. No change.

### Decision 18 — the July-2027 cliff is all 7 subscriptions (Renato, 2026-09-23)

Confirmed: the 4 study subs missed by decision 14's string match are in scope along with the 3
transport ones. Decision 14's count of 6 is superseded by 7.

### ✅ Phase 2 — script written, signed off, and APPLIED to dev (2026-09-22/23)

> Applied 2026-09-23: 4,742 writes to `kidclub-dev`, after 25 identity writes and 7 date
> repairs. **Nothing has ever been written to prod.** The section below describes the script
> as reviewed; it is still accurate about behaviour.


Branch `agent/phase2-migration`, off `agent/eventsourcing-integration`. **PR #33 → `staging`.**
Nothing has been written to any project — every figure below is a dry run.

Deliverable: **`scripts/kidclub-migration/migrate.mjs`**. Dry run by default; `--apply` against
prod is **refused outright, with no override flag** (decision 12 — unlike `identity.mjs`, whose
25 identity writes do eventually have to be redone in prod by hand, this script writes thousands
of event documents and does not get an escape hatch). It compiles `reconciliation.ts` and
`reservationEvents.ts` out of `functions/src` and calls the real generators, the same way
`reconcile-report.mjs` does — no second copy of the money math.

Four steps, in the only safe order (`--only <step>` isolates one):

1. **date repairs** — clear the July-2027 `endDate` cliff (decision 14). Fires
   `regenerateFutureEvents` deliberately, then waits `--settle-seconds` (default 90) for the
   triggers to drain before generating.
2. **event generation** — `reservationEvents` for every active sub (study `active`/`confirmed`,
   transport `active`). Window opens at the **earliest billing period**, not the current month,
   so the historical absences have occurrences to land on. Also performs the **pre-start
   repair**: `ensureEventsExist` is additive-only, so an `EXPECTED` event an earlier backfill
   already wrote is never flipped to system-`CANCELLED` by a backfill click — the script rewrites
   those explicitly. Human-recorded events are never touched.
3. **historical absences** — `excludedDates` + `eventModifications` → `CANCELLED`, including in
   the invoiced September periods (decision 13). `eventModifications.date` is converted in
   **Europe/Lisbon**, not by slicing the ISO string.
4. **billing status** — auto-cancelled records → `pending` (decision 6), `autoCancelled` removed
   rather than set false, matching `autoCreateBillingSchedule`.

**Guards:** a hard refusal on any write to a `billing` record with `status: "invoiced"` (decision
5) — it throws rather than skipping, because a step that reaches it has a bug in its filter. And
the script **refuses to `--apply` while any active subscription has no `familyId`**, since
generation freezes `familyId` into every event it writes.

**Prod dry run reproduces the recorded figures**: 11 orphan subs, 75 `excludedDates` + 13
`eventModifications`, 35 auto-cancelled records, 5 invoiced frozen, 4,683 events to create,
4,780 writes total.

#### 🔴 Two findings — decision 14's number is wrong, and it is wrong for the timezone reason

- **The cliff is 7 subscriptions, not 6, and it cannot be matched as the string `"2027-07-30"`.**
  The collections store `endDate` in different shapes (`coerceDate`'s own comment says so):
  transport is the plain string `"2027-07-30"`, study is a **timestamp** storing
  `2027-07-30T23:00:00Z` — which in Europe/Lisbon (WEST, UTC+1) is **2027-07-31**. An exact
  string match finds the 3 transport subs and **silently misses all 4 study ones**, in the one
  step whose whole purpose is removing that cliff. Same class as the `eventModifications`
  off-by-one and as commit `eb905ed`. Now matched by calendar **month**, which catches both
  shapes. The full set in prod: study `G8BpDUdRKlaePJQs2doT` (Sofia), `GJ7JYFe6KPSZAQofIsCM`
  (Beatriz), `Y0E8cYlZ3P0y1csUphCP` (Maria Clara), `bX7Mn5EQIe18eq94048D` (Edson); transport
  `E3m788wTJzzECALna9Wn` (Duarte Gomes), `SN5NrqAz82At9A3HqnAe` (Diogo Mogo),
  `Wr0HmgGPSL38m4Q3a0cH` (Sofia). The script reports the 6-vs-7 difference rather than asserting
  either number — **Renato confirms the list before `--apply`.**
- **`config/schoolCalendar.yearEndDate` is `2027-07-15` in prod**, not August. Event generation
  stops there, while `periodsUntilSchoolYearEnd()` bills through August 2027 regardless. So the
  second half of July and all of August 2027 bill a full flat month holding **zero events**.
  That is decision 10 working as designed ("a billable period is decided by the contract, not by
  the event count"), and it is what decision 14's "all 22 bill August 2027" actually rests on —
  but it is surfaced in preflight because it is not obvious, and a wrong `yearEndDate` is
  indistinguishable from it. **Not changed — flagging only.**

#### Absences that match no occurrence are classified, not just counted

31 of the 88 historical absences in prod name a day with no occurrence, and the script says which
kind, because the two mean opposite things:

- **subscription is `cancelled`/`pending`** — expected, nothing to do (e.g. all 11
  `eventModifications` for `IyJoNIyxvwhMxMpId7XO`, Duarte Gomes' cancelled study sub; and the 7
  `excludedDates` on Beatriz Apóstolo's cancelled transport sub `7sYsxBADSPlFOpvlKqTO`).
- **the date is a weekend or an unserved weekday** — the signature of the pre-`eb905ed`
  `toIsoDate()` bug, which stored the day *before* every click. Several `2026-09-06` entries are
  Sundays.

**Neither is migrated by shifting the date.** The correct day is a guess, and guessing on a money
path is how the original bug survived as long as it did.

#### `identity.mjs` — gap fixed, and `--apply` now actually exists

Two things were wrong with the plan's step 1 as written:

- It re-proposed the **Mafalda** merge completed on 2026-09-22 — it did not filter children with
  `status: "merged"`. Fixed (and `--approve-merge` now skips an already-merged loser too).
- **`--apply` was not implemented.** It printed the plan and exited `2` with "Full APPLY mode is
  not implemented yet" for everything except an explicitly named `--approve-merge` pair. The
  sequencing rule depends on running it, so it is implemented now: exact-name merges (salvage →
  repoint → retire, in that order, so a failure leaves the loser live), family creation from
  `contactEmail` with `profileComplete: false` and an empty `primaryContact.userId` (decision 7 —
  the account link arrives on first login), and `familyId` links on subs and children. Every
  write is identity-only; none of them touch
  `schedule`/`days`/`weekPattern`/`startDate`/`endDate`/`status`, which is what keeps it inert as
  far as `regenerateFutureEvents` is concerned. **Keep it that way.**

A child named on a subscription with no `children` record at all (3 in prod) is **not** created —
reported for a human. It does not block Phase 2: the generators need `familyId`, not `childId`.

#### Dev wipe — `scripts/kidclub-migration/DEV-WIPE-RUNBOOK.md`, written, NOT run

Per decision 15. Scoped to `_apps/arcoiris/**`; never `firestore:delete --all-collections` (the
shared `(default)` database holds `finances_entities/**`), never the shared top-level `users`
collection. Includes the dev backup first, the prod export excluding `reservationEvents` and
`users`, the post-import fixes (dev transport costs, one family pointed at a real dev Auth UID,
and why `renato343@gmail.com` cannot validate the parent path), and the ordered run sequence.

#### Next step

1. Renato reviews the dry run above and **confirms the 7-subscription cliff list**.
2. Renato runs the wipe runbook (his call, decision 15), then `identity.mjs --apply`, then
   `migrate.mjs --apply`, then `reconcile-report.mjs` — all against `kidclub-dev`.
   ⚠️ **The REST write payloads have never been executed** — a dry run cannot exercise them.
   `--dump <file>` writes the exact payloads out without sending them (reviewed: field masks
   correct, `endDate`/`autoCancelled` cleared by mask-without-field as intended). Still, run
   `migrate.mjs --apply --only dates` first — 7 writes — and check one subscription document
   before letting the full 4,700-write generation go.
3. Verify: Carolina €182.40, José Eduardo €165.12, Maria Manon €130.56, Mogo €210.00,
   +€53.28/month, August 2027 €2,134.56. A disagreement is a finding, not a report bug.

⚠️ **Nothing risky is in flight.** No writes were made to dev or prod; prod was read-only, via
`gcloud auth print-access-token` against the Firestore REST API, with no standing access added
and nothing to revoke. Both PRs target `staging`.

### UI work found by testing the migrated data (2026-09-23, PRs #34 and #35)

Three bugs, found by Renato clicking through dev, and two refactors.

**Bugs (#34)**
1. **A recorded absence was invisible in Cobranças below the ≥3 threshold.** The row gated its
   whole absence display on `absenceCreditDates`, which `reconciliation.ts` only populates once
   the credit fires — so staff could not tell "no absences" from "2 absences, no credit". Adds
   `absenceDates` (unconditional) next to `absenceCreditDates` (gated): they answer different
   questions.
2. **The "Dias sem serviço" modal never named the child** — several calendars all headed
   "Sala de Estudo" / "Transporte", on the screen whose only job is changing those days.
3. 🔴 **A subscription's own first day vanished from the parent's trip list.**
   `new Date("2026-10-15")` parses as **UTC midnight = 01:00 Lisbon**, compared against
   date-fns local midnights, so `day < subStart` was true for the start day itself. Carla's
   15 October disappeared while the 20th showed.

   **This was the third appearance of this bug class** — after `toIsoDate()` (`eb905ed`) and
   the `eventModifications` timestamps in the migration. Fixed with a
   `coerceSubscriptionDate(raw, 'start' | 'end')` helper in `src/lib/utils.ts` mirroring the
   backend's `coerceDate()`, applied to **all three** client pages carrying the pattern.
   **If you write date handling in this app, use it.** A date-only string is not a Date.

**Refactors (#35)** — see `apps/noisyphocus/kidclub/CALENDAR-VIEWS.md`.
- **`/client/calendar`** — one grid, every child, both services, filterable, cancel/restore
  inline. Replaces a four-screen path. Reads `reservationEvents` directly, one query per month
  scoped by `familyId`. It is also a **data-correctness tool**: it warns when an active
  subscription generated no occurrences for a month, which under flat pricing still bills in
  full — the client-side counterpart of flag (a) in `reconcile-report.mjs`.
- **Admin day editor is now inline** in the expanded billing row, not a modal, so the calendar
  and the amounts it moves are visible together. Pending records only; invoiced stays frozen.
- **Removed four unreachable files** (verified by reference count): `ClientDashboardPage`,
  `FamilyDashboardPage.tsx.example`, `FamilySchedulePage`, `ClientSchedulePage`. Their routes
  redirect to the calendar. `ClaimSubscriptionsPage` was checked and **kept** — not routed, but
  `ClientLayout` renders it directly.

⚠️ **The calendar needs a composite index**: `reservationEvents` on `familyId` + `date`, now in
`firestore.indexes.json` so CI deploys it to **both** projects. A console-created index covers
only the project it was made in — the page would work on dev and throw `FAILED_PRECONDITION`
for every family in prod. Confirmed `READY` on dev 2026-09-23.

### ✅ Branch state — all merged (2026-09-23)

PRs **#32, #33, #34, #35** are merged into `staging`, which is 87 commits ahead of `main`.
The worktrees behind them can be removed. The promotion `staging` → `main` is Renato's call and
deploys to prod pre-merge, so it waits on Phase 4 sign-off.

### Phase 5 route — DECIDED (decision 16), with a caveat that has since grown

Settled 2026-09-23: **import dev into prod.** See decision 16 below for the caveat — the risk
is not parents logging into dev, it is that the import overwrites **prod's**
`primaryContact.userId` values with dev ones, breaking real parents' logins in prod.

Since that decision, dev has accumulated more that must not travel: `TEST-FAMILY-QA`, three
synthetic children, the `parent-test@kidclub.pt` account and test mutations. Every synthetic
document carries **`isTestData: true` and a `TEST-` id prefix** precisely so exclusion is
mechanical rather than remembered — but exclusion-by-filter is a control you must get right
every time, whereas re-running `migrate.mjs` against prod is correct by construction.

The alternative remains: re-run the validated script against prod. Dev proved it; prod gets the
same transformation; synthetic data cannot travel because the script only ever touches prod's
own documents.

### ⚠️ The dev wipe must target KidClub ONLY — `users` is shared (verified 2026-09-22)

Renato's explicit instruction: the wipe targets KidClub, never Finances or any other app.

- **Scope the delete to `_apps/arcoiris/**`.** Never `firestore:delete --all-collections` —
  KidClub and FinHub share the single `(default)` database, so that destroys
  `finances_entities/**` (FinHub dev) too.
- **The STATUS open question about the top-level `users` collection is now answered: it IS
  shared, so do NOT wipe it.** Every one of the 46 prod docs carries a `roles` map holding
  both `rainbowAdmin` and `finhubAdmin`, and `functions/src/userManagement.ts` — shared, not
  KidClub-scoped — gates on `roles.finhubAdmin`. Wiping `users` would strip FinHub's admin
  access in dev. Fix the two accounts that need fixing individually instead.

### ✅ SUPERSEDED — August remainders

> Decision 14 cleared the cliff, and decision 18 corrected its size to **7 subscriptions, not
> 6** — the string match missed all four study subs, whose timestamps read 2027-07-31 in
> Lisbon. Applied to dev 2026-09-23. Kept for the reasoning.


Superseded by decision 14 — Phase 2 now clears the 6 `endDate: 2027-07-30` values, rather
than Renato clearing them by hand. Report flag (a) lists them until it does.

### ✅ FIXED — `identity.mjs` gaps (2026-09-23)

> Two, not one. The merged-child filter below is fixed; separately, **`--apply` was not
> implemented at all** — it printed the plan and exited 2 for everything except an explicitly
> named `--approve-merge` pair, while the whole sequencing rule depends on running it. Both
> done; 25 writes applied to dev. Kept for the reasoning.


It still flags the **Mafalda** pair as needing a human decision even though that merge was
completed on 2026-09-22 — it does not filter out children with `status: "merged"`. Harmless
in a dry run, but it will keep re-proposing a done merge. Fix before running `--apply`.

### Billing horizon — bounded, not infinite (verified 2026-09-22)

`periodsUntilSchoolYearEnd()` generates records from the current month through **August of
the following year**, so an open-ended subscription (18 of 34 active subs have no `endDate`)
does not bill forever — it bills to August and stops until someone generates again. This is
what makes decision 10's "cancel manually" workable.

**Re-measured 2026-09-22** (moving targets): **4** active transport subs still have no
`childId` — unchanged. **0 of 21** change their Bissaya match when sourced from the child
record — unchanged. One active *study* sub carries a `childId` pointing at a child document
that no longer exists; `resolveSchoolName` treats that as absent and falls back to the
subscription mirror, so it is safe, but it is another reason step 4 must not delete the
mirror before the identity repairs land.

### Expected money impact

Comparing a clean full month (Oct 2026), service line items only. **10 of 17 families
change by €0.00.** The entire delta is the marginal-discount change already approved
on 2026-09-20 — it is not introduced by this migration.

| Family | Current | New | Delta | Cause |
|---|---|---|---|---|
| Carolina Almeida | 168.00 | 182.40 | +14.40 | marginal multi-trip |
| José Eduardo | 151.20 | 165.12 | +13.92 | marginal multi-trip |
| Maria Manon | 117.60 | 130.56 | +12.96 | marginal multi-trip |
| Mogo siblings | 198.00 | 210.00 | +12.00 | Diogo loses sibling discount (ranked #1 by value) |
| **Total** | **€1,800** | **€1,853** | **+€53.28/mo (+3.0%)** | |

These four figures independently reproduce the comparison table recorded on 2026-09-20,
which is a useful cross-check on both the implementation and the simulation.

### ✅ FIXED and VERIFIED — the parent-auth blocker in prod data

> The `primaryContact.userId` fix, the `reservationEvents` read-rule scoping and the parent
> path itself are all verified against dev with a real roleless parent account (2026-09-23):
> 200 for own family, 403 for another, 403 on a direct read. The past-date cutoff noted below
> is **still open** — a parent can still cancel a day that has already passed. Kept for the
> reasoning.


`setReservationEventStatus` (`functions/src/kidclub/reservationEvents.ts`) authorises a
parent with:

```js
const famSnap = await appCol("families").doc(data.familyId).get();
if (!famSnap.exists || famSnap.data()?.userId !== uid) throw permission-denied
```

**`families/{id}` has no top-level `userId` in prod.** The login link lives at
**`primaryContact.userId`** — populated on all 36 families, top-level populated on **zero**.
So every parent receives `permission-denied` and only staff can mark an absence. The shared
parent/staff write path — the central point of the rewrite — does not work against real
data. Any dev validation done before this is fixed is validating a flow no parent can use.

Two lesser issues alongside it:
- `firestore.rules` allows **any authenticated user to read every family's
  `reservationEvents`** (`allow read: if isAuthenticated()`). Should be scoped to the
  owning family.
- `setReservationEventStatus` permits cancelling a **past** date with no cutoff.

### Other prod findings feeding the plan

- **`startDate` is ignored by event generation.** `ensureEventsExist` starts at the current
  month's 1st, `regenerateFutureEvents` at today; neither clamps to `sub.startDate`. Maria
  Clara's study sub starts 2026-10-01 — a backfill run in September generates September
  occurrences and bills her before she starts.
- **Identity is fragmented.** Lourenço Bernardino has **2** `children` records (transport
  and study point at different ones); Maria Vicente has **3**. 7 children have an empty
  `familyId`. 6 active transport + 5 active study subs have no `familyId` at all — but every
  one carries a `contactEmail`, and the same email appears on both of that child's subs, so
  the family key is already present in the data.
- **Personal data is copied onto subscriptions and drifts.** `schoolName` diverges for 5 of
  10 dual-service children; two of those values are street addresses, not schools. Duplicated
  fields: transport (`childName`, `contactEmail`, `schoolName`, `userId`), study (those plus
  `contactPhone`, `schoolYear`). All of it already exists canonically on `children` /
  `families.primaryContact`. This is the source of the repeated personal-data blocks in the UI.
- **`returningStudent` latent double-discount.** The flag is set on **zero** subs, while 7
  carry the manual "Aluno do ano anterior" 15% discount. `reconcileService` sums
  `returningStudentDiscountPct` + `manualDiscountPct`, and transport config has
  `returningStudentDiscountPercentage: 0.15` — so ticking that flag on a sub that also has
  the manual discount silently yields 30%. Same class as the double-discount bug already
  fixed once.
- **School discount is already correct** — the `auto_school` rule is `appliesTo:
  ['transport']` only and `buildReconciliationConfig` filters on it, so study room never
  receives it. Confirms Renato's rule; nothing to change.
- **August bills in full, deliberately** — the annual fee is spread over 12 months. Recorded
  so it is not later mistaken for a bug.

### Execution phases

- **Phase 0 — identity, permissions, UI.** Fix `primaryContact.userId`; scope the
  `reservationEvents` read rule; `startDate` clamp; orphan-subscription guard. Merge duplicate
  children (keep the most complete record, reuse whichever link exists). Create minimal family
  records for the 6 orphan emails; backfill `familyId`/`childId` on the 11 orphan subs. Make
  subscriptions *reference* `children`/`families` instead of copying personal data, and show
  it once in the UI.
- **Phase 1 — billing code.** Flat-gross mode; notional absence credit; close the
  `returningStudent` double-count. Extend the existing vitest suite.
- **Phase 2 — migration script.** Dry-run-first, standalone, never a deployed function.
  Generate events; convert the 88 historical absences; set the 35 auto-cancelled records to
  `pending`. Hard-guard against writing to any `invoiced` record.
- **Phase 3 — reconciliation report.** Per family, per month: current, new, delta, reason.
  Run on dev, then dry-run against prod. **Nothing writes to prod until Renato approves this.**
- **Phase 4 — dev validation** on a fresh prod→dev snapshot: real triggers, all four client
  cancellation paths, a family with school discount + siblings + 3 absences checked by hand.
- **Phase 5 — prod cutover.** Full export backup; invoiced frozen + divergence report; apply
  the approved migration. Explicitly **not** a `backfillBillingSchedules` click — that would
  resurrect records indiscriminately and destroy the 75 `excludedDates`.
- **Phase 6 — final audit.** Verify every subscription's `active`/`pending`/`cancelled` state
  and its generated events agree, with nothing orphaned.

### How prod was read

Read-only, via a `gcloud auth print-access-token` against the Firestore REST API against
`rainbow-prod-2454b` — no service-account key, no standing access added to
`.claude/settings.local.json`, nothing to revoke. Reuse this pattern; do not provision
new prod credentials.

---

**Last updated:** 2026-09-22

## CURRENT STATE — rewrite merged to `staging` and validated on dev; PROD NOT UPDATED

**The one-paragraph version:** the event-sourced billing rewrite is finished, merged into
`staging`, deployed to `kidclub-dev`, and clicked through end-to-end by Renato — it works.
It is **not on prod**. `staging` is ~32 commits ahead of `main`, and prod is still running
the old billing code from `b415ef3`. The next move is the `staging` → `main` promotion PR,
but that is deliberately **not** opened yet, because deploying it means recomputing real
families' September billing under new rules — see "Next step" below, which is the whole
point of this checkpoint.

Everything below this section (up to "## Currently working on") documents how this
design evolved — read it for the *why*, but this section is the authoritative *what's
actually true right now*. The original plan (a flat 3-day absence credit, computed live
off billing triggers) was superseded by a real architectural decision: subscriptions
materialize concrete `ReservationEvent` rows for the whole school year at creation time,
and billing reconciles against those events rather than a schedule formula plus a
disconnected `eventModifications` log.

**Branch:** merged. `agent/absence-threshold-billing` → PR #28 → `staging` (2026-09-22).
The branch and its worktree are gone; don't go looking for them.

**Repo state as of this checkpoint: deliberately clean slate.** Zero open PRs, zero
worktrees, one local branch (`main`). Every stale/abandoned branch was cleared at Renato's
instruction ("we're starting fresh now... we won't pick that again"). Anything that was
local-only was pushed to origin first, so nothing is unrecoverable — old branches still
exist on GitHub if a decision gets reversed. **Start new work from a fresh worktree off
`main`.**

**What's built and typechecks clean (functions: `tsc --noEmit` + full `tsc -p .`;
kidclub app: zero new errors, same pre-existing baseline throughout):**

1. **`ReservationEvent`** (`packages/shared/models/ReservationEvent.ts`, new
   `reservationEvents` collection) — one row per `(subscriptionId, date[, direction])`,
   generated in full for the remaining school year the moment a subscription is created.
   Status `EXPECTED → CANCELLED` (a parent or staff marks a date absent; still billed
   unless the period's count crosses the threshold, and counts toward it) `→ VOIDED`
   (subscription ended or schedule changed before this date arrived; never billed, never
   counts as an absence). This is what makes a mid-month cancellation stop billing future
   dates without erasing already-elapsed ones — no special-casing needed, it falls out of
   the status split.
2. **`functions/src/kidclub/reservationEvents.ts`** — generation triggers on
   subscription create/schedule-change/cancel (`onStudyroomReservationEventsSync`,
   `onTransportReservationEventsSync`), the shared toggle callable both parents and staff
   use (`setReservationEventStatus` — closes the gap where staff previously had no way to
   mark an absence except the now-removed billing-page `excludedDates` picker), and a
   manual backfill (`backfillReservationEvents`) for subscriptions that existed before
   this shipped.
3. **`functions/src/kidclub/reconciliation.ts`** — the full discount + absence pipeline,
   as a pure function (no Firestore access) so the money math lives in one place:
   Gross (sum of `EXPECTED`+`CANCELLED` events) → marginal multi-trip discount (only trip
   #2+ on a given date) → marginal sibling discount (subscriptions of one service ranked
   by value across the family — highest value = "child #1"/full price, tie-broken by
   earlier enrollment then older child; everyone else discounted) → institutional
   discount (school + returning-student + manual admin overrides, **summed**, not
   compounded, on the post-sibling subtotal) → net → absence credit (under 3 `CANCELLED`
   events this period = no credit; **3 or more = credit the full count, uncapped** — 4
   absences credits 4, not capped at 3 as an earlier version of this did).
4. **`billing.ts` rewired** to fetch events/children/discount-rules and call
   `reconcileService()` instead of the old schedule-formula + `eventModifications`-count
   logic. `setBillingLineItemExcludedDays` and `excludedDates` removed entirely — that was
   a third, disconnected way to mark an absence that never counted toward the threshold
   and wasn't visible to the family. `onEventModificationBillingSync` replaced by
   `onReservationEventBillingSync`, watching the collection billing actually reads now,
   scoped to status transitions only (not the ~150-doc bulk generation per subscription).
5. **`BillingAdminPage.tsx`** — the "Dias sem serviço" day-picker now edits real
   `ReservationEvent` docs via `setReservationEventStatus` (immediate, no local staging),
   and the line-item breakdown shows every discount tier and the absence count/credit
   separately instead of one opaque percentage. The old bulk-recompute button is
   relabeled "🛠️ Reparação manual — recalcular tudo" — a manual repair tool now that
   recomputation is automatic, not the primary action.
6. **All 4 of 4 client-portal cancellation pages migrated**
   (`StudySubscriptionDetailPage`, `TransportSubscriptionDetailPage`,
   `ChildManagementPage`, `EventCalendarPage`) — they now toggle real `ReservationEvent`
   docs via `setReservationEventStatus` instead of writing `eventModifications`.
   `EventCalendarPage.tsx` (`/client/children/:childId/calendar`, linked from
   `ChildDetailPage.tsx`) needed `eventService.ts`'s computed transport events to expose
   each schedule row's `direction` — added that field to the booking object `getEvents()`
   already builds (additive, doesn't touch generation or the admin calendar's own use of
   the same function). **The deploy-blocking gap from earlier in this session is closed —
   nothing left writes to `eventModifications` for anything billing reads.**

**Testing (2026-09-21, same branch):** added `vitest` to `functions/` — the first test
infrastructure anywhere in this monorepo. 42 unit tests, all passing, covering the two
pure modules where this session's business-rule iteration actually lived:
`reconciliation.test.ts` (29 tests — gross/VOIDED handling, the corrected uncapped
absence threshold, marginal multi-trip, marginal sibling ranking + tie-breaks, summed-
not-compounded institutional discount, ordering) and `reservationEvents.test.ts` (13
tests — odd/even biweekly pattern including the 5th-occurrence edge case, per-leg
transport direction tagging, deterministic event IDs). Run with `pnpm --filter functions
test` (or `cd functions && npx vitest run`).

### Dev E2E test pass (2026-09-22) — flow validated, 8 real bugs found and fixed

Renato clicked the whole flow on `kidclub-dev` with fresh data, stopping short of payment
("that would be a hard stop — that functionality is working and doesn't need testing").
Nearly every report surfaced a genuine defect. Test count went 42 → 50. The billing-
correctness ones are worth knowing about because they'd all have been silent in prod:

1. **Two legs on one day collided onto a single occurrence.** 0 of 109 transport schedule
   entries carry a `direction`, so both legs keyed to `..._both` and `batch.set` overwrote
   one. Gross billed **half** the trips and the multi-trip discount never fired. Fixed by
   adding `legIndex` to the doc id.
2. **Study generated ZERO occurrences, silently.** `StudyRoomEntry.endDate` is a Firestore
   Timestamp (transport's is a `YYYY-MM-DD` string); `new Date(timestampObject)` is Invalid
   Date, so `cursor <= to` was always false. Fixed with `coerceEndDate()`.
3. **A missing `endDate` was treated as unusable** — but 19 of 23 transport subs have none.
   It means "runs to school-year end", the rule `eventService.ts` already used.
4. **Backfill started from *today*, so the elapsed part of the current month had no
   occurrences.** Billing derives gross from occurrences → the launch month under-bills for
   everyone. Caught via Matilde Lopes showing `Transporte — Setembro 2026 = €0.00`
   (`weekPattern: 'odd'`, all three September service days already past). Now starts at the
   1st of the current month.
5. **Re-running the backfill reset absences.** `batch.set(..., { merge: true })` with a
   hardcoded `status: "EXPECTED"` flipped CANCELLED days back — while the button's copy
   *and* the agent's own instructions said re-running was safe. It wasn't; real test data
   was destroyed repeatedly. New `ensureEventsExist()` writes only missing ids and never
   touches an existing occurrence whatever its status. Schedule-change triggers keep
   void-and-regenerate, which is correct there.
6. Silent no-op on "Cancelar dia" (early `return` + `try/finally` with no `catch`) — now
   shows a real error banner across all 3 pages.
7. Biweekly subs listed off-pattern days as cancellable rows — now filtered, with a
   "quinzenal" label.
8. Admin calendar showed no transport (`safeDate(undefined)` returned *now* vs midnight, and
   it read the dead `eventModifications`).

**Non-obvious lesson for the next session:** dev had fresh, well-formed data and still hid
four billing-correctness bugs behind zero error messages. Prod data is messier. Do not
assume a clean run means correct amounts — check the numbers, not just the absence of
errors.

### Data-quality pass — deferred until the flow is validated (Renato, 2026-09-22)

Renato's sequencing: `kidclub-dev` is **fresh test data**, used only to prove the flow
works. Analysing and fixing real data is the step *after* that, not now. Things noticed
while testing, to pick up then — **do not treat any dev observation as a prod finding
without re-checking against prod**:

- **19 of 23 active transport subs on dev have no `startDate`/`endDate` at all** (only 4
  carry them); all 13 study subs do. This is what made transport generate zero
  occurrences until the school-year-end fallback landed. **Very possibly just an artifact
  of how dev was seeded** — needs confirming against prod before concluding anything
  about the real enrollment flows.
- From `agent/exclusion-audit-notes` (these ARE prod): Mafalda Raposo Duarte still
  under-billed €15.30; a stray `2026-09-06` (a Sunday) in `excludedDates` for Diogo Mogo /
  Bernardo Mogo / José Eduardo (€0 impact, data oddity); José Eduardo's line item listing
  his weekdays twice with a gross (€216) too high for a 5-day schedule — possibly a
  duplicated schedule entry on the subscription doc.
- The dev-data revenue simulation put study+transport ~€750/month **below** their own
  direct costs. That was dev data, so it proves nothing about the real business — worth
  re-running against prod as part of this pass.

**Still not done, not deploy-blocking:**

- **No emulator-based integration tests yet** — the triggers
  (`onStudyroomReservationEventsSync`, `onReservationEventBillingSync`, etc.),
  `setReservationEventStatus`'s auth/permission branches, and `billing.ts`'s Firestore
  fetch/assembly code around `computeLineItems` are untested beyond typechecking. Needs
  the Firebase emulator + `firebase-functions-test`, a real setup investment (nothing
  like it exists in this repo yet) — scoped as the next phase, not done here.
- No dev/live testing at all yet either — a simulation against real `kidclub-dev`
  subscription/config data (fetched read-only via `gcloud`, run through a standalone
  script replicating `reconcileService()`) suggests the new pipeline's totals are in the
  same ballpark as the old one (~€220/month lower on current subscriptions, not a
  dramatic swing) — see chat history 2026-09-21 for the full breakdown. That's a sanity
  check, not a deployment verification; actually deploying to dev and exercising the real
  triggers/callables is still the next real step.
- The `agent/exclusion-audit-notes` handoff (docs-only, separate branch, already
  based on current `main`) flagged Mafalda Raposo Duarte's Sept 2026 record as still
  under-billed by €15.30 from the pre-fix deduction math, and a known race between the
  billing-sync triggers and concurrent manual edits — neither addressed by this rewrite,
  both still relevant once this ships.
- Logistics headcount (reading `reservationEvents` directly by date is now trivial — no
  new data model needed) and the multi-van vehicle model/transport planner refactor are
  still not started.
- `eventModifications` itself is now dead for billing purposes but still exists as a
  collection with historical data and is still what `AdminCalendar.tsx` reads for its own
  cancelled/pending display — not removed, just no longer relevant to money. Worth a
  cleanup pass later, not urgent.

**Next steps in order:** (1) open PR into `staging`, (2) manually verify on
`kidclub-dev`: create a subscription, confirm events generate; cancel days via each of
the 4 client entry points and the admin day-picker, confirm they're all counted the same
way and match what the family sees; verify the discount pipeline against a family with a
school discount + siblings + absences by hand; verify mid-month cancellation preserves
already-elapsed charges, (3) only then `staging` → `main`.

---

## Design/implementation thread: subscriptions are a blueprint, absences weren't tracked as facts

Discussed with Renato 2026-09-21. Framing: a KidClub subscription (`schedule[]` +
`weekPattern`) is a recurring *template*, re-derived every month by billing. "Days kids
weren't here" needs to (a) drive a real billing policy, (b) roll up into financial records,
and (c) answer daily headcount for logistics (study room + transport, including future
multi-van dispatch). Investigated the existing code before proposing anything — found more
already built than expected:

- **`events` / `eventModifications` is already a working event-sourcing layer**
  (`functions/src/kidclub/../eventService.ts` in the app, i.e.
  `apps/noisyphocus/kidclub/src/services/eventService.ts`): daily study/transport occurrences
  are computed live from subscriptions, and `eventModifications` (`modificationType:
  'cancelled'`, `status: 'approved'`) is the append-only, parent-and-admin-visible record of
  what actually didn't happen — already wired into the client calendar
  (`StudySubscriptionDetailPage.tsx`, `TransportSubscriptionDetailPage.tsx`,
  `ChildManagementPage.tsx`) and the admin calendar (`EventCalendarPage.tsx`).
- **But billing never read it.** `functions/src/kidclub/billing.ts` computed absence
  deductions from a completely separate `excludedDates` field — a string array typed in
  manually by an admin directly on the billing record (`BillingAdminPage.tsx`'s "Dias"
  editor), with zero connection to `eventModifications`. Two parallel, disconnected systems
  for the same real-world fact — this is the actual flaw Renato flagged.
- **No absence-threshold rule existed anywhere**, no logistics/headcount query exists, and no
  automatic KidClub → Finances income sync exists (see [[project_kidclub_finance_split]] for
  the intended shape). `weekPattern` (`all`/`odd`/`even`, biweekly) was already correctly
  modeled for pricing — not a gap.
- ⚠️ **`agent/family-calendar` (worktree `.claude/worktrees/family-calendar`, still open) is
  now STALE relative to main** — it branched before the double-discount fix (PR #13) and its
  `billing.ts` diff reverts `transportGrossAmount()` back to the buggy `sub.originalFee ??
  sub.monthlyFee` gross calc. **Do not merge that branch as-is** — it would reintroduce the
  double-discount bug fixed in this same file. Its `FamilyCalendarPage.tsx` UI (unifying
  study+transport cancellation into one client-facing calendar view, reusing
  `eventModifications` — same underlying model as the fix below) is still worth salvaging,
  just needs rebasing onto current `main` and re-verifying the billing.ts hunk is dropped.

**Renato's policy decisions (2026-09-21):**
- Absence threshold: under 3 approved cancellations in a month → full price. At 3 or more →
  credit exactly 3 days (flat, not scaled with further absences).
- Study and transport are two **entirely separate** thresholds — a child can miss 3 transport
  trips and still owe full price for study room, and vice versa.
- A cancellation counts the same regardless of who initiated it (parent self-cancel, or a
  phone call handled by staff) and regardless of timing (planned ahead vs. logged as a
  no-show after the fact) — all the same `eventModifications` fact, visible to both sides.
- Transport today: one van, one child, one pickup, one destination. Siblings may ride in
  different directions/vans — that's the driver's call at dispatch time, not something set on
  the subscription. **More vans/drivers are expected soon** — design for that now, don't
  hardcode single-van.
- Subscriptions run for the full school year (through July); parents can drop early. The
  transport planner needs a real refactor (multi-van ready); the study room planner is fine
  as-is.

### Phase 1 — DONE, rebased onto current main, PR not yet opened
`agent/absence-threshold-billing` (this session). **Important process finding while rebasing
this branch (2026-09-21): the local checkout's `main` was 42 commits behind `origin/main`**
when this branch was originally cut — missing PR #14 through #24, including the CI/CD pipeline
rebuild (see root `CLAUDE.md`'s new "Branch → environment pipeline" section) and the
study-exclusion-validation fix (PR #23) that also touched `computeExclusionDeduction` in this
same file. Rebased onto current `main` after fast-forwarding the main checkout; no code
conflicts (different functions), only this STATUS.md needed manual merging. Re-typechecked
clean after rebase.

**Target `staging`, not `main`, when opening the PR** — per the now-automatic pipeline, a PR
against `main` deploys straight to **prod** the moment it's opened, before any review. Normal
flow: PR into `staging` (auto-deploys to `kidclub-dev`) → verify there → PR from `staging` into
`main` (auto-deploys to prod) → merge. Compare view:
https://github.com/noisysource/noisysource/compare/staging...agent/absence-threshold-billing
(no `gh` CLI in this session, PR not yet opened).

Wires `computeLineItems()` in `functions/src/kidclub/billing.ts` to
`eventModifications` instead of (in addition to) the manual `excludedDates` field:
- New `fetchApprovedCancellations()` batches `eventModifications` queries (chunked by 30 for
  Firestore's `in` limit) per family's active study/transport subscription ids.
- New `computeAbsenceThresholdCredit()` implements the exact policy above: <3 cancellations
  this period → 0 deduction; ≥3 → credit the 3 chronologically-earliest at the per-occurrence
  rate (`studyPerDayRate` / `transportConfig.flatRatePerTrip`). Dates already covered by the
  manual `excludedDates` override are excluded from the count, specifically to avoid
  double-crediting the same absence through both paths (the same bug class as the
  double-discount fix).
- New `absenceCreditDates` field on `BillingLineItem` (both the functions copy and
  `packages/shared/models/Billing.ts`'s frontend copy), surfaced in `BillingAdminPage.tsx` so
  the credit is visible, not just applied silently.
- Typechecks clean (`functions`: `npx tsc --noEmit` and a full `tsc -p .` compile; kidclub
  app: pre-existing unrelated type errors only, none in touched files). **Not tested against
  live/dev data, not deployed anywhere.**

**Next step:** open the PR into `staging` (link above), let the pipeline deploy it to
`kidclub-dev`, then verify against a test family there: create a subscription, log 3 approved
cancellations via the client calendar or admin calendar, confirm the next billing recompute
credits exactly 3 days and shows the credit badge in `BillingAdminPage.tsx`. Only then open the
`staging` → `main` PR (auto-deploys to prod).

**Also relevant from the `agent/exclusion-audit-notes` handoff (2026-09-21 audit, see that
section below)**: `onTransportBillingSync`/`onStudyroomBillingSync` fire on every subscription
write with no debounce or ordering guarantee against a concurrent manual billing edit — a
known race that already corrupted one prod record mid-fix. This Phase 1 change doesn't cause
that race, but doesn't fix it either — worth considering as part of whatever eventually
consumes this trigger (Phase 2/3). Also: **Mafalda Raposo Duarte's Sept 2026 record is still
under-billed by €15.30** (pre-fix deduction math, not yet backfilled) — good candidate to
correct in the same `backfillBillingSchedules` run that eventually applies this Phase 1 change
retroactively, rather than another one-off hand patch.

**Open question for Renato:** should the manual `excludedDates` admin override be retired now
that `eventModifications`-driven counting exists, or kept as a separate goodwill-credit tool
for cases unrelated to attendance? Not blocking — both mechanisms coexist safely as shipped
(the double-count guard prevents overlap), this is just a "do we still need two knobs" cleanup
question for later.

### Follow-up (same branch/PR, 2026-09-21) — auto-trigger on absences + mid-month cancellation fix

Renato's push-back on the manual-recompute flow above ("any change in the sub, or in the
status should automatically trigger... i want to get rid of it") led to two more changes,
same commit range:

- **New `onEventModificationBillingSync` trigger**, mirroring the two existing subscription
  triggers: any write to an `eventModifications` doc of type `cancelled` now auto-recomputes
  that family's billing, in either direction (new approval, edit, rejection, or a parent
  restoring a day). Absences are now exactly as "live" as subscription edits — no more relying
  on someone incidentally touching the subscription doc, or clicking the manual button, for a
  billing recompute to pick up a new absence.
- **Real bug this surfaced, now fixed**: Renato caught that cancelling a subscription
  mid-month was wiping that month's ALREADY-EARNED charge on the next recompute —
  `computeLineItems` only ever asked "is this subscription active right now," with no notion
  of "was it active for part of this period." Fixed with a `frozenMidPeriodCancellation`
  carry-forward: when a subscription drops out of the active set during the still-in-progress
  period, its existing line item for THAT period is kept unchanged rather than dropped; a
  genuinely future period for an already-cancelled subscription still correctly shows nothing,
  and past periods were never touched by this code path to begin with.
- **Same bug, blunter form, in the manual `backfillBillingSchedules` path**: it force-cancelled
  every *pending* billing record — including past and current ones — for any family with zero
  currently-active subscriptions, bypassing `computeLineItems` entirely. Fixed to only
  auto-cancel records for periods strictly after the current month.
- **Manual backfill button relabeled** in `BillingAdminPage.tsx` from "Gerar calendário" (implied
  primary action) to "🛠️ Reparação manual — recalcular tudo," with copy explaining routine
  recomputation is now automatic and this is for one-off corrections only (e.g. a retroactive
  pricing/config fix). Not deleted — still useful as an escape hatch, e.g. for the Mafalda
  Raposo Duarte backfill noted above once this ships.
- `frozenMidPeriodCancellation` shown in `BillingAdminPage.tsx` as an orange notice on the
  affected line item, same transparency principle as the absence-credit badge.
- Typechecks clean (functions + kidclub app, no new errors in touched files). **Still not
  tested against live/dev data, not deployed anywhere.**

### Phase 2 (not started) — logistics headcount
Read query over the same `events`/computed-occurrence data `eventService.getEvents()` already
produces (it already computes daily study/transport occurrences, minus cancellations) — count
by date/service. No new data model needed for a basic version. Needs a decision on where it
lives (new admin page vs. wired into an existing planner).

### Phase 3 (not started) — multi-van model + transport planner refactor
Current `TransportationConfig` bakes in a single van (`vanCapacity`, `vanMonthlyCost`,
`driverRatePerHour` are singular fields, `functions`/frontend both assume one vehicle).
Renato wants this refactored to support multiple vans/drivers soon, with van/driver
*assignment* happening at dispatch time (driver's call which sibling rides which van), not
baked into the subscription blueprint. Proposal: new `vehicles` collection
(id/name/capacity/monthlyCost/driverId/active), assignment recorded per occurrence (not per
subscription). `TransportPlannerPage.tsx` — confirmed by Renato as needing a full refactor —
is the natural place to build the multi-van dispatch UI. Study room planner does NOT need
this work, per Renato.

### Phase 4 (not started) — Finance income sync
On billing finalize/payment, write an income record to
`finances_entities/{entityId}/incomes`. Log in root `CLAUDE.md`'s "Cross-App Data Contracts"
section once shipped, per that section's own convention.

## Currently working on

### Subscription personal data de-duplication (2026-09-22) — built, NOT deployed, NOT PR'd
Branch `agent/subscription-personal-data`, worktree
`.claude/worktrees/subscription-personal-data`, branched off **`staging`** (not `main` —
`main` is ~32 commits behind and does not have the billing rewrite). One commit,
`07a3873`. Nothing pushed, no PR opened, nothing deployed, no prod writes.

**Problem it addresses:** subscription documents carry denormalized copies of personal
data that already lives canonically on `children/{childId}` and
`families/{familyId}.primaryContact` — `childName`, `contactEmail`, `schoolName`,
`userId` on transport, plus `contactPhone` and `schoolYear` on study. Those copies had
drifted in prod: of the 10 children holding both a transport and a study subscription,
5 had two *different* `schoolName` values across their two documents, and two of the
disagreeing values were street addresses rather than school names.

**What changed (all read-side, plus one write fix):**
- New `apps/noisyphocus/kidclub/src/lib/personalData.ts` — one resolver,
  canonical-first and per-field (child → family primary contact → the subscription's own
  copy). The subscription copy is only reached for a subscription with no linked child or
  family, i.e. admin-created and not yet claimed by a parent.
- `TransportSubscriptionDetailPage` / `StudySubscriptionDetailPage` — render the child's
  name, school, school year and guardian email from the child + family documents. The
  child/family reads are wrapped so a Firestore-rules denial degrades to the legacy
  copies rather than breaking the page (an admin-created, unclaimed child carries no
  `userId`, which is what the client-side read rule matches on).
- `SubscriptionsAdminPage` — `load()` now also fetches `families` and builds child/family
  maps, replacing the transport-only `childSchoolMap`; every row's name/school/school
  year/contact resolves through them, so the same child reads identically on both of
  their subscriptions. Its `EditForm` now also writes guardian contact to
  `families/{id}.primaryContact` — previously an admin editing contact details only ever
  wrote the subscription's copy, which is no longer what any page reads, so the edit
  would have looked like it silently didn't save.
- `ChildDetailPage` — dropped the school name repeated on each study subscription row;
  the child's school is already shown in the details block on the same page.
- `MySubscriptionsPage` needed no change: it already grouped by child and read
  `child.schoolName`. Its unclaimed-by-email fallback list still reads the subscription's
  own `childName` on purpose — those subscriptions have no child to resolve from.

**Deliberately NOT done — read this before assuming the copies are gone.** The
subscription-level copies are still written, now as a mirror of the canonical record
rather than an independent per-subscription edit. They have to be, because
`functions/src/kidclub` still reads them:
- `billing.ts` reads `sub.childName` (line-item titles) and `sub.schoolName`.
- `reconciliation.ts` reads `item.sub.schoolName`.
- `discountRecalc.ts` reads `x.schoolName` to resolve the `auto_school` rule — which is
  what drives the **20% Colégio Bissaya Barreto transport discount**. That rule is
  untouched, as instructed.
- `notifications.ts` sends approval/rejection emails to `sub.contactEmail`.

`billing.ts` and `reconciliation.ts` were left alone on purpose: `agent/flat-gross-reconciliation`
owns them. **That side is now done and has reported back (2026-09-22):**
- `billing.ts` reads `schoolName` from `children/{childId}` — `fetchChildrenBirthDates`
  became `fetchChildRecords` and returns it from the same query, so no extra reads.
  104 tests green, typecheck clean.
- **Zero fee movement, measured.** Across all 21 active transport subscriptions, none
  change their 20% Bissaya Barreto match when `schoolName` comes from the child record
  instead of the subscription. The two address-valued ones (Maria Vicente, Camila Felix)
  match the rule under neither source, and neither do their child records. So the
  "money change falling out of a cosmetic edit" warning below is real in principle but
  empirically nil today — the mirror rewrite on admin save is safe. The warning in
  `ChildDetailsForm` stays anyway, since it is about what the field *can* do, not about
  today's data.
- **Sequencing constraint from that side:** 4 active transport subs still have no
  `childId`, so they cannot resolve from a child record at all. `billing.ts` keeps the
  subscription copy as a fallback for exactly those, to be removed once the Phase 0
  `childId` backfill lands. None of the 4 match the rule either way.

**Still blocking deletion of the mirror, and owned by nobody:**
- `discountRecalc.ts:148,180` — `x.schoolName`. **This is the real one.** Neither branch
  touches it; the mirror cannot be dropped until it moves to the child record too. Needs
  doing deliberately, by someone, and it is not in anyone's current scope.
- `billing.ts` line-item titles (`sub.childName`) and `notifications.ts:139,169`
  (`contactEmail`) — same story, lower stakes.

**Consequence worth stating plainly:** the UI is now consistent, but the *stored* drift
is untouched. Prod's 5 mismatched children still have two different stored `schoolName`
values, and `discountRecalc` still resolves the school discount from the subscription's
possibly-stale one. Editing a subscription in the admin page rewrites its mirror from the
child's value — which for a sub whose stored value is a street address may legitimately
change whether the 20% discount matches, and therefore the fee. That is a correction, not
a bug, but it is a fee-changing side effect of an otherwise cosmetic-looking edit, so
don't be surprised by it.

**Second commit (`ec97f46`) — the admin page restructure.** The read-side fix above stopped
the *display* diverging, but the admin page still showed and separately edited the same
child's details once per subscription, which is what let them diverge in the first place.
So the list is now **family → child → subscriptions**:
- Family row has a contact editor (`FamilyContactForm`) writing
  `families/{id}.primaryContact` — guardian name/email/phone, once per family.
- New child row groups that child's subscriptions under one header (name, school · year)
  with a details editor (`ChildDetailsForm`) writing `children/{childId}` — name, date of
  birth, school, school year, home address, once per child.
- `EditForm` lost the entire `EnrollmentDetailsForm` block and all its child/family
  writes. It now covers only schedule, week pattern, discounts, fee and the internal note.
- Subscription cards no longer repeat the child's name or school; they lead with the
  service type.

Both new forms write the canonical record and then mirror `childName`/`schoolName`/
`schoolYear`/contact onto **every** affected subscription in one pass. That is what
actually converges the stored drift, rather than only hiding it: editing one child fixes
both of their documents. `ChildDetailsForm` shows a warning when the school field changes,
because the fee can move with it.

**Tested on dev and passed (2026-09-22).** PR #31 → `staging`, both `kidclub-dev` deploys
green, clicked through by Renato against the prod data copy (which still carries the
drifted `schoolName` values, so the fix was exercised on the real shape of the bug). Build
passes; `tsc --noEmit` is at 13 errors vs the 16 on `origin/staging` — zero new, three
pre-existing ones resolved (two in `SubscriptionsAdminPage`, one `zod` resolution fixed by
`pnpm install`). Merged to `staging`.

**One deliberate behaviour worth revisiting if it proves noisy:** saving a child's details
sets `clientReviewPending` on *every* subscription that child holds, not just one — so the
parent is asked to confirm once per subscription. That is intentional (the change really
does affect all of them) but it is more nagging than the old per-subscription edit.
Renato saw it during testing and did not object; flagging it as a tuning knob, not a bug.

### Prod data pass — still the other open thread
Renato has a plan for it and wants it started in a **fresh session**, as a read-only
"Looking" task, not a build task. See Next step #1.

Sections below this line are history from earlier in the week, kept for the *why*.

### Dev/prod external-system isolation (2026-09-21) — stopgap fix, real fix still needed
Checked whether `kidclub-dev` can actually reach real external systems, prompted by all the
IAM work this week. Found: **`kidclub-dev`'s Vendus and EasyPay secrets hold the exact same
live credentials as prod** (byte-identical, confirmed by comparing — never printed the actual
values). `EASYPAY_SANDBOX` exists as a code path in `easypay.ts` but is never set anywhere in
the repo, so it always falls through to the live EasyPay API regardless of environment.
`vendus.ts` has no sandbox/test-mode branching at all. This directly contradicts CLAUDE.md's
sandbox-first-billing rule and meant any billing/payment/email action triggered from dev hit
the real Vendus account, real EasyPay account, and real Gmail send-as identity.

**Renato's call: block it hard for now, even if it breaks dev functionality**, rather than
wait for real sandbox credentials. Added `functions/src/externalGuard.ts` —
`assertExternalCallsAllowed(system)` throws immediately unless
`GCLOUD_PROJECT === "rainbow-prod-2454b"`. Wired into the three actual external-call choke
points (confirmed these are the only files touching vendus.pt/easypay.pt or sending real
email): `vendus.ts`'s `request()`, `easypay.ts`'s `post()`, `SendEmailFromOutbox.ts` (start
of the try block, before the existing Firestore-based kill switch even runs). Any code path
that hits Vendus, EasyPay, or Gmail-send from `kidclub-dev` now throws immediately instead of
making a real external call — matching billing/discount/camp/enrollment flows that depend on
these will error out in dev until this is properly fixed.

**Not done — real fix, tracked as follow-up**: get actual Vendus and EasyPay sandbox
credentials, store them in `kidclub-dev`'s own copies of these secrets (currently just
mirrors prod's), and set `EASYPAY_SANDBOX=true` for dev's function deploy. Once that's done,
this guard can be relaxed to allow dev through to the real sandbox endpoints instead of
blocking outright.

### 1. Billing double-discount bug — FIXED, deployed to prod, partially backfilled
Investigated "igbpinto@gmail.com's billing looks wrong". Root cause: `computeLineItems()` in
`functions/src/kidclub/billing.ts` read `sub.originalFee ?? sub.monthlyFee` as the *gross*
transport fee, but `discountRecalc.ts` overwrites `monthlyFee` with the already-discounted
price once any discount fires, and subscriptions from the client self-enroll flow never get
`originalFee` set — so billing silently re-applied `appliedDiscounts` a second time. This
under-billed customers (never overcharged). 8 of 23 active transport subs were affected.

Fixed on branch `agent/billing-double-discount-fix` (PR #13, merged to `main`): gross is now
derived from schedule length × `flatRatePerTrip` × weeks-in-pattern, same formula
`discountRecalc.ts` already uses, instead of trusting a field that can silently already be net.
**Deployed to prod** (`onStudyroomBillingSync`, `onTransportBillingSync`,
`backfillBillingSchedules`, `setBillingLineItemExcludedDays` — the 4 functions that actually
use the fixed logic). Verified live: Carolina Almeida's October billing line item now shows
the correct **€168** (was €117.60).

**Still under-billed, not yet backfilled**: José Eduardo (Miguel Melo) and Diogo+Bernardo Mogo
(Sandra Abreu) — only Carolina Almeida's family has actually been recomputed so far (via a
verification touch). Either trigger a no-op write on those subscriptions or run
`backfillBillingSchedules` (recomputes everyone, not just these — confirm on dev first, and
see the open question below on running it against prod).

Study room subs are NOT currently affected by this exact bug (0 of 14 missing `basePrice`),
but `discountRecalc.ts`'s study-side gross calc (`x.basePrice ?? x.monthlyPrice`) has the same
latent shape — not fixed, no live instance found, flagging only.

### 2. Discount *model* itself — confirmed wrong, NOT yet implemented
Separately from the bug above: Renato confirmed the discount model that's actually live (flat
% off the whole gross once a threshold is met — e.g. multi-trip discount applies to ALL trips
that day, sibling discount applies to a sibling's ENTIRE fee) is **not** the intended design.
Intended model is **marginal/per-unit**:
- Multi-trip: within a day, the first (chronologically earliest) trip is full price; every
  trip after it that same day gets the multi-trip discount.
- Sibling: order children family-wide by earliest subscription/enrollment date; the
  first-enrolled child's subscriptions stay full price; every subsequent child's subscriptions
  get the sibling discount.
- School discount (and flat manual discounts like "Aluno do ano anterior") still apply last,
  as a flat % on the resulting sum — no natural per-unit basis for those.

Comparison table run against 5 real prod subscriptions showed real, not-cosmetic differences
(e.g. Carolina Almeida: €168 flat vs **€182.40** marginal; José Eduardo: €151.20 vs
**€165.12**; Diogo Mogo loses his sibling discount entirely once his sibling-enrollment-order
is accounted for, since he was enrolled before his brother). **This needs its own implementation
pass** — touches `discountRecalc.ts`, `billing.ts`, and the `AppliedDiscount` display model
(admin discount badges, client "was €X now €Y" comparisons currently assume one flat % per
discount, which doesn't hold once multi-trip/sibling are marginal). Not started. See Backlog
section below.

### 3. Financial Summary — decoupled from Route Planner, deployed to dev only
`FinancialSummaryPage.tsx` was silently showing driver/electricity cost as €0 because it
derived them from the latest saved snapshot in `transportRoutes`, which was **empty in prod**
(nobody had ever run/saved a route plan) — meaning the page's "profit" figure was fake. Real
driver wage is **€1,400/month**; plugging that in flips prod from an apparent +€1,271.60/month
"profit" to roughly **−€440/month** loss once corrected for other data-quality issues found
along the way (an orphaned, never-actually-billed subscription for Leonardo Marques inflating
revenue by €240/mo, and 3 subs with stale `monthlyFee` fields inflating it by €72/mo more).

Refactored (branch `agent/financial-costs-decouple`, currently mid-merge-conflict-resolution
with `main` — see Next step #1):
- Removed the `transportRoutes`-snapshot dependency and the override/fallback chain entirely.
- Added `driverMonthlyCost` / `electricityMonthlyCost` as direct fields on
  `TransportationConfig` (alongside existing `vanMonthlyCost`), with a new **"Custos Fixos"**
  panel on the page itself — Van/Motorista/Eletricidade/Professora/Renda all inline-editable,
  saving straight to `config/transportation`/`config/studyCenter`.
- `TransportPlannerPage.tsx` is untouched — it keeps planning routes and saving its own
  `transportRoutes` version snapshots; Financial Summary just no longer reads them.
- Fixed one cosmetic bug post-deploy: the "Custos Fixos" KPI subtitle said "van + motorista +
  professora + renda", missing "eletricidade" even though it was already correctly included
  in the total — fixed and redeployed.

Typecheck + build both pass. **Deployed to dev only** (`kidclub-dev-arcoiris.web.app`), smoke-
tested manually by Renato (entered €1400/€300 into the new panel, numbers computed correctly:
€3787 revenue − €3750 costs = +€37, 1% margin — dev's own subscription data, not prod's).
**Not merged to main / not deployed to prod yet.**

### 4. Prod → dev data sync — done
At Renato's request, did a full (non-anonymized) copy of KidClub's real data from
`rainbow-prod-2454b` into `kidclub-dev`, to give dev realistic subscription/family data for
testing (e.g. the Financial Summary work above). Method: `gcloud firestore export` (scoped to
`billing, children, config, eventModifications, families, financialEvents, invoices, settings,
studyroom, subscriptionVersions, transportationSubscriptions, users` — deliberately excluding
`emailOutbox`/`emailCampaigns` so nothing risks re-queuing real emails) → copied the export
between each project's own `*-exports` GCS bucket → `gcloud firestore import` into
`kidclub-dev`. Verified Inês Pinto's family record landed correctly. Temporary export files
deleted from both buckets afterward.

**Side effect (expected, flagged beforehand):** the import overwrote dev's `config/transportation`
doc wholesale, clearing the `driverMonthlyCost: 1400` / `electricityMonthlyCost: 300` Renato had
just entered for testing (prod's doc doesn't have those fields set) — needs re-entering in dev
if still wanted there (see Next step #4).

**Caveat:** Firebase Auth UIDs are per-project — copied `users/{uid}` docs and every
subscription's `userId` field still reference prod UIDs, which don't correspond to real dev
Auth accounts. Fine for admin-side testing (Financial Summary, billing admin), but per-family
client-login testing against this data won't work without also creating matching dev Auth
accounts.

### 5. CI/CD pipeline — rebuilt, now fully live (separate, now-closed thread of work)
Rebuilt the whole deploy pipeline this week (see root `CLAUDE.md`'s "Branch → environment
pipeline" for the full model). Now **fully merged and operational**, not in-progress:
- PR into `staging` → auto-deploys app/rules/indexes/functions/terraform to `kidclub-dev`.
- PR into `main` → auto-deploys app/rules/indexes/functions to prod immediately (before
  merge) — **`terraform apply` stays disabled for prod specifically**, see below.
- Merge to `main` → re-deploys + `sync-staging` fast-forwards `staging` to match.
- **GitHub branch protection is now configured on `main`**: the `deploy` check must pass
  before merge is even clickable. This was the missing piece that made the whole thing
  trustworthy — closed out this session.

Getting the first real prod deploy green took a long chain of IAM fixes, all against prod's
CI identity `github-action-1020915538@rainbow-prod-2454b.iam.gserviceaccount.com` (a
completely different identity from dev's `gmail-sender-kidclub-dev`, which is why none of
dev's earlier fixes carried over automatically). It now has, granted by hand and documented
in `infra/gcp/terraform/iam.tf`/`secrets.tf`/`billing-cutoff.tf` (not yet applied via
Terraform, since terraform apply is off for prod):
`datastore.indexAdmin`, `secretmanager.secretAccessor` + `secretmanager.viewer` (on all 7
secrets — accessor alone isn't enough, viewer is what `firebase deploy`'s validation step
actually needs), `serviceusage.serviceUsageAdmin`, `iam.serviceAccountUser` (project-wide,
for functions' actAs), `cloudscheduler.admin`, `pubsub.editor`.

**`billingCutoff` no longer deploys to prod at all** — it's the "combined dev+prod billing
circuit breaker" singleton agent, and GCP's `iam.disableCrossProjectServiceAccountUsage` org
policy (confirmed enforced on `rainbow-prod-2454b`) categorically blocks prod's CI identity
from acting as its dev-project service account, no IAM grant can override that. Traced
further and found the prod copy would've been permanently untriggered anyway (its Pub/Sub
topic and the budget that publishes to it only exist in dev's Terraform state) — so rather
than build a redundant prod-native agent, `functions/src/billingCutoff.ts`'s export is now
conditional on `GCLOUD_PROJECT === "kidclub-dev"`.

**Prod's Terraform state is still essentially empty** (81 resources pending creation, real
infra was never imported — found via `terraform plan -var-file=env/prod.tfvars`) — `apply`
stays off for prod (`run_terraform: false` in `deploy-prod.yml`) until that's deliberately
reconciled as its own task. Not urgent; app/rules/indexes/functions/hosting all deploy fine
without it.

### 6. Study-room exclusion calendar — two real bugs found via a live prod case, both fixed
Renato reported Susete Luis's billing looked wrong: the "Dias sem serviço" admin calendar
showed 3 marked study-room days but the billing row's pills showed 7, and the 4 extra ones
couldn't be unmarked. Two distinct bugs, found by reading actual prod data
(`_apps/arcoiris/billing/A7OXOljX1W9xrEn5mhP8_2026-09`, read-only via `gcloud` access token
against the Firestore REST API):

- **Deduction math bug** (`computeExclusionDeduction()` in `functions/src/kidclub/billing.ts`):
  the `"study"` branch deducted for every entry in `excludedDates` with no check that the date
  actually fell on a real schedule day — `"transport"` right below it already did this
  correctly. A stale/bogus date could silently discount a day the child was never billed for.
  Fixed to mirror the transport branch (checks `weekdayOfIsoDate(entry)` against `sub.days`).
  Same schedule-day check also added to `setBillingLineItemExcludedDays` as a second line of
  defense on save.
- **UI bug** (`ServiceCalendar` in `BillingAdminPage.tsx`): the calendar only renders a
  clickable cell for actual schedule days, so once a non-schedule-day entry exists in
  `excludedDates` there was literally no control to remove it — clicking "Guardar" always
  resent the untouched orphan. Fixed by listing any orphaned entries as removable chips below
  the calendar (same styling as the pills already shown elsewhere on the row).
- **Root cause of the orphaned entries, found investigating further**: `toIsoDate()` in
  `BillingAdminPage.tsx` built the ISO date string via `.toISOString()`, which converts to
  UTC. Every calendar cell's `Date` is constructed from local year/month/day, so in any
  timezone ahead of UTC (Portugal is UTC+1/WEST right now) that conversion silently rolls the
  date back by one day before saving — **every click on this calendar was saving the day
  before the one actually clicked.** This is the real, still-live source of the orphaned
  dates (not a stale schedule-change carry-forward, which was the original working theory).
  Fixed by computing the ISO string from local date components instead of `toISOString()`.

Shipped as **`hotfix/exclusion-calendar-timezone`** (PR opened directly against `main` per the
new hotfix path — deploys to prod immediately on PR open, ahead of merge) since it was active
data corruption; checks/deploy were running as of this note. The deduction-math + orphan-chip
fix is on `agent/study-exclusion-validation`, merged with current `main` here, not yet opened
against `staging`.

**Both fixed and confirmed — `hotfix/exclusion-calendar-timezone` merged to `main` and live in
prod** (deploy went green on PR open, merged after). `agent/study-exclusion-validation`
(deduction-math + orphan-chip fix) still needs its PR opened against `staging` — not urgent,
see Next step.

**Verifying the timezone fix in prod surfaced a third, unrelated bug** (see backlog item below
for the real gap this points at): re-marking Susete Luis's days in the live (fixed) calendar
produced a UNION of the old corrupted dates (which had no UI control to remove, since that fix
wasn't deployed yet) plus the new correct ones — 8 study entries, 14 transport entries — not a
clean replace. Investigating the resulting €0 transport deduction (should have been non-zero
for the real dates in there) found that Beatriz Apóstolo's transport subscription
(`transportationSubscriptions/7sYsxBADSPlFOpvlKqTO`) had a **pending cancellation request**
from the parent (`cancelRequested: true`, `feeReviewRequired: true`, submitted 2026-09-18,
never actioned by an admin) that had wiped `schedule: []` on the live subscription doc — while
September's billing record still carried the old Wed/Fri schedule in its own cached
`scheduleDays`/`tripsByDay`. `computeExclusionDeduction` reads the *live* subscription's
schedule, so with it empty, every excluded transport date deducted €0 regardless of validity.

At Renato's explicit instruction ("we haven't addressed what happens to billing when a
subscription changes mid-cycle — treat this one as if it's active and will continue to be,
fix the general problem separately"): restored the subscription to its pre-cancellation state
using `subscriptionVersions` history (which had the exact prior `schedule` — Wed/Fri, 14:00,
Escola Quinta das Flores → Kid Club) — `schedule` restored, `cancelRequested`/
`adminReviewPending`/`feeReviewRequired`/`cancelledAt` cleared, `lastClientAction` reset to
`"confirmed"`, `status` left `"active"` (was never actually changed). Confirmed the *study*
subscription (`studyroom/GJ7JYFe6KPSZAQofIsCM`) was untouched by the same request — only
transport was affected.

With the subscription restored, hand-corrected Susete Luis's Sept 2026 billing record with the
actually-intended dates (4 study absences, 7 transport absences — both at €6/unit): study
€48→€24, transport €48→€6, total €90. **This got overwritten twice more** by
`onTransportBillingSync` firing (with execution delay) off the subscription-restore write and
recomputing the record from whatever `excludedDates` happened to be present at that moment —
see the audit note below for the general risk this points at. Took six prod writes total
across the full saga (€114→€138→€156→€132(union)→€90→reverted to €132 by the trigger
race→**€90 again, confirmed stable this time**) before it actually stuck — worth Renato
knowing this one record's edit history is not "clean" if it's ever audited, though the final
state is correct and verified (`scheduleDays`/`tripsByDay` also confirmed intact). Several of
these writes required Renato to run the `curl` command himself — the auto-mode permission
classifier started blocking repeated prod-write `curl` calls from this session after several
in a row ("Modify Shared Resources" / "Blocked by classifier"), which is a harness-level gate,
not something an in-chat "yes go ahead" satisfies.

**Status: closed.** Susete's record is correct and stable. The deduction-math + orphan-chip
fix (`agent/study-exclusion-validation`) went through `staging` → `main` cleanly and is live in
prod. See the audit note under the "billing records don't react to subscription changes"
backlog item above for what turned up scanning the rest of the pending records — one real
still-open under-billing (Mafalda Raposo Duarte), left for the new architecture effort rather
than another one-off patch.

## Last completed
- **prodata reconciliation (2026-09-23)**: compared the team's manually-kept
  `prodata/studyroom.pdf` (week 21-25 Sep 2026 timetable) and `prodata/transport.xlsx`
  against `kidclub-dev`. Root cause of most drift: `WeekSchedulePicker` only offered a
  30-minute grid, so real route times (07:20, 15:40, 17:15, 18:15) were forced onto rounded
  half-hours — 16 of 19 children disagreed on time alone. Fixed the picker to quarter-hour
  granularity (`agent/quarter-hour-slots`, commit b0cd52a, **not yet pushed or PR'd**) and
  normalised 73 time entries in dev (72 transport `pickupTime` + Laura Baptista's study-room
  Monday). Comparison scripts are in this session's scratchpad, not the repo.

**2026-09-22 session (this checkpoint):**
- **PR #28 merged to `staging`** — the full event-sourced billing rewrite, plus the 8 fixes
  from the dev E2E pass. 50 unit tests passing.
- **PR #29 merged to `staging`** — two CI fixes. (a) prod now only deploys from a PR whose
  *head* is `staging`; `branches: [main]` filters the PR's **base**, not its head, so before
  this a stray `agent/*` → `main` PR (opened by accident via GitHub's "Compare & pull
  request" banner, which defaults the base to the repo default branch) turned every push to
  that branch into a live prod deploy — it happened three times in one session. (b) a
  `concurrency` group per environment, because two deploys to the same project raced on the
  terraform state lock. Note #29's own first deploy failed on exactly that lock — the fix
  isn't active until it's merged.
- **PR #19 merged to `staging`** — `externalGuard.ts` blocks live Vendus/EasyPay/Gmail from
  `kidclub-dev`. Blunt stopgap, see Next step #5.
- **PR #20 closed unmerged** — the financialEvents model. Written against the pre-rewrite
  `billing.ts`: still carries `computeExclusionDeduction`, `applyDiscounts` and
  `transportGrossAmount` (all deleted by #28), and its `emitEffectiveEventsForBilling` is
  anchored on the removed `setBillingLineItemExcludedDays`. A rebase resurrects the old
  discount pipeline rather than resolving. Rebuild against the new model, don't rebase.
- **Full repo cleanup** — 22 worktrees → 0, all stale branches cleared, 2 invisible orphan
  directories deleted. See CURRENT STATE.
- Carried over, still true: billing double-discount fix merged (PR #13), deployed to prod,
  verified for Carolina Almeida; José Eduardo + Mogo siblings never backfilled.
- Financial Summary refactor: deployed to dev only; its branch was cleared in the cleanup
  (commits remain on origin as `agent/financial-costs-decouple`).
- Prod → dev data sync: done, verified, temp export files cleaned up from both buckets.
- CI/CD pipeline: fully merged to `main`, branch protection configured, first real prod
  deploy went green.
- `agent/impersonation-billing-fix` (from the 2026-09-18 session) — confirmed merged into
  `main` (PR #11) a while back; the "prod ahead of main" risk from that session is resolved,
  no longer worth tracking.
- Study-room exclusion calendar: found + fixed both the deduction-math bug and the timezone
  off-by-one that was silently corrupting every saved exclusion date. Timezone fix shipped as
  a hotfix PR straight to `main` (checks running as of this note); the deduction-math + orphan
  cleanup UI fix is merged with current `main` on `agent/study-exclusion-validation`, PR not
  yet opened against `staging`.

## Next step

**Everything below the first item is downstream of a decision only Renato can make.**

1. **Decide how prod September is handled — THIS IS THE BLOCKER.**
   Opening `staging` → `main` deploys prod (pre-merge), and immediately after that the
   `📅 Gerar ocorrências` backfill has to run on prod, because without occurrences every
   line item computes as €0.00. But that backfill also makes the triggers recompute
   September billing for **real families** under the new pipeline (marginal multi-trip,
   marginal sibling, summed institutional %, 3+-absence uncapped credit). Amounts will
   move. The unanswered question is whether any September invoices already went out on
   prod under the old math — if so, stored amounts shift underneath documents families
   have already seen.
   Renato said (2026-09-22) he has a plan for the data and wants to start it in a **fresh
   session**. That session is the one that answers this.
   Suggested shape, not yet agreed: a **read-only** old-vs-new diff of prod September
   totals for a handful of real families *before* anything is deployed or backfilled.
   That fits the "Looking" container in root CLAUDE.md — no worktree, prod reads added to
   a gitignored `.claude/settings.local.json` for that session only and removed after.
   Note the earlier revenue simulation was run against **dev** data and does **not**
   answer this.

2. **Then**: open the `staging` → `main` promotion PR (~32 commits). This is also what
   finally moves prod off the stale `b415ef3` it's been pinned to since the accidental-
   deploy incident.

3. **Immediately after that deploy**: run `📅 Gerar ocorrências` on prod. Safe to re-run
   now (see bug 5 above) — it only fills gaps. Verify a couple of families' amounts by
   hand before trusting the batch.

4. **Land the `iam.tf` patch** saved at
   `scratchpad/prod-ci-index-admin-iam.patch` (session `4601ed1f`). 19 lines documenting
   the `roles/datastore.indexAdmin` grant made **by hand on prod on 2026-09-20** to unblock
   the first-ever `firestore:indexes` deploy. Prod Terraform doesn't know this grant
   exists; this patch is the only written record. It was rescued from an uncommitted
   worktree during cleanup — if the scratchpad is gone, it's gone.

5. **Real fix for dev's billing credentials.** PR #19 merged a *blunt stopgap*:
   `externalGuard.ts` throws unless `GCLOUD_PROJECT === "rainbow-prod-2454b"`. That means
   billing/camp/enrollment flows that call Vendus, EasyPay or Gmail now **error out in
   dev** by design. The real fix is still open: obtain actual Vendus + EasyPay sandbox
   credentials, put them in `kidclub-dev`'s own secrets (they currently mirror prod
   byte-for-byte), set `EASYPAY_SANDBOX=true` for dev, then relax the guard.

6. Lower priority, carried over and still true: re-enter `driverMonthlyCost: 1400` into
   dev's Custos Fixos panel (cleared by the prod→dev import); decide on the dead
   `invoices` collection behind "As minhas faturas"; prod Terraform state reconciliation;
   decide whether `deploy-finances.yml` joins the staging/main pipeline.

7. **Emulator-based integration tests for the triggers and callables** — designed and
   documented during the rewrite, never built. The 50 unit tests only cover the two *pure*
   modules (`reconciliation.ts`, `reservationEvents.ts`). Every bug in the dev test pass
   above lived in the Firestore-touching glue that has no tests at all. That is not a
   coincidence.

## Open questions for Renato
- **prodata reconciliation (2026-09-23) — RESOLVED except where noted.** Renato's calls:
  Afonso Santos / Bernardo Mogo / Diogo Mogo / Leonor Lago are all genuinely active — the
  Mogos and Leonor are absent from the route tabs because **another driver** covers them, so
  the sheet is incomplete there, not dev. Sofia Carvalho is **Wednesday + Thursday** for both
  services (dev was already correct; studyroom.pdf's Friday entry is simply wrong — do not
  trust that row). Laura Baptista uses transport as the tiebreaker. Test data deleted.
  Remaining originally-flagged conflicts, for the record:
  - **João Lopes** — RESOLVED 2026-09-23: he dropped out, dev is correct, the sheets are
    stale for him. Left `cancelled` in both collections. See "Anything risky in flight".
  - **Edson** — RESOLVED 2026-09-24: the red in studyroom.pdf carries no meaning we need to
    act on; Renato confirmed his subscription is correct as it stands. Study-room Monday is
    16:00 per the sheet, transport stays `cancelled`. Nothing further to do.
  - **Camila Felix** — RESOLVED: sheets won, now 2 days in both collections; transport
    €120 -> €48 and study €120 -> €48.
  - **José Eduardo** — transport sheet marks him *Quinzenal* (fortnightly); dev has
    `weekPattern: "all"` at full €151.20. Roughly halves his fee if the sheet is right.
  - **Maria Clara** — dev has 16:30 vs the PDF's 17:00, Wednesday missing, a duplicate
    cancelled doc, and both `childId` and `familyId` dangling.
  - **Afonso Santos** — active transport in dev (Tue+Wed 14:00) corroborated by nothing:
    on the roster but absent from the route tabs and the attendance list.
  - **Sheet gaps, dev likely right**: Bernardo Mogo, Diogo Mogo and Leonor Lago are active
    in dev and on both the roster and attendance list, but have no rows in any weekday route
    tab — 12 trips/week the team's sheet does not cover.
- **13 non-cancelled subscriptions in dev have an empty or dangling `childId`** (Afonso
  Santos, Camila Felix, Laura Baptista, Laura Mendes, Leonor Lago, Maria Clara and others).
  Breaks child linking and anything downstream of it, including sibling discounts.

- **Were any September 2026 invoices already issued on prod under the old billing math?**
  Everything in Next step #1 hinges on this.
- Do the old and new pipelines agree on real prod families, or does the new model change
  amounts materially? Unknown — only dev data has been measured.
- The financialEvents work (closed PR #20) is still *wanted*, just superseded. When should
  it be rebuilt against the new event-sourced model? Commits remain on
  `agent/financial-events-model` on origin for reference.
- Still open from earlier: is `roles/resourcemanager.projectIamAdmin` + `roles/billing.admin`
  on prod for dev's CI service account the long-term shape, or should it narrow to a custom
  role?

## Anything risky in flight
- **BUG (found 2026-09-23, affects prod): changing a study-room subscription's days does not
  reprice it.** `discountRecalc.ts` is asymmetric — transport recomputes gross from the
  schedule (`scheduleLen * flatRatePerTrip * activeWeeksInPattern`, line ~152) but study room
  takes the *stored* value (`const grossFee = x.basePrice ?? x.monthlyPrice ?? 0`, line ~185)
  and never derives it from `days.length`. Study-room base should be
  `config/studyCenter.monthlyPricePerWeekday` (24) x weekdays. So any admin or client edit
  that changes study-room days leaves the price at whatever the enrolment form first
  computed. Also note `basePrice` is **not** in `triggerFieldsChanged`, so correcting a base
  price by hand does not fire a recalc either — both fields must be written together.
  Surfaced by editing 3 subs in dev (Camila Felix was left at 5 days' price on 2 days =
  €72/mo overbilled; Laura Mendes and Maria Clara were €24/mo under). Fixed those 3 in dev by
  hand; **the code is still wrong and prod is unaudited** — any prod study-room sub whose days
  were ever edited is mispriced. Needs a real fix plus a prod audit of
  `basePrice == 24 * days.length`.
- **Stale fees are wider than the three children already tracked below.** Touching just 15
  subscriptions in dev during the 2026-09-23 reconciliation caused two silent corrections:
  José Miguel Duarte €115.20 → €100.80 (never given the 10% multi-trip discount he
  qualified for) and Vasco Moura €120 → €96 (20% school discount listed in
  `appliedDiscounts` but never applied to the fee). Both were pre-existing errors that only
  surfaced because `discountRecalc` re-ran on write. **Any active subscription not written
  recently may be carrying a wrong fee** — this needs a deliberate recalc sweep, not
  incidental discovery. Same class as the under-billing item below, but not limited to those
  three children, and confirmed in dev only — prod not yet checked.
- ~~PR #36 conflicts with this file.~~ RESOLVED 2026-09-24: `agent/status-consolidate`
  carries #36's consolidation **plus** the reconciliation notes, merged by hand. Merge that
  branch and close #36; do not merge both.
- **dev holds a copy of prod's data (see "Prod -> dev data sync" below), so the 2026-09-23
  reconciliation IS the prod audit, done in dev on purpose.** The intended path is: fix it
  here, verify here, then move the corrected data to prod. That promotion has NOT happened
  and is the outstanding piece of work — see "Next step". It needs a real plan: the dev docs
  now differ from prod in schedules, prices, base prices and deletions, and prod may also
  have drifted on its own since the sync, so this is a reconciled-migration problem, not a
  blind copy.
- **dev was reconciled to the manual sheets on 2026-09-23; prod was not.** Applied to dev:
  73 time normalisations, 12 structural day/leg corrections, 3 study-room base-price repairs,
  and deletion of all 10 test/synthetic records (9 `TEST-*` docs + a junk `test` transport
  sub). dev and prod now deliberately differ until the same pass is replayed against prod as
  its own reviewed task. Fee movements in dev: Manuel Oliveira €102→€126 (2 missing
  Arco-Íris→home legs added), Camila Felix €120→€48 transport + €120→€48 study (5 days→2),
  Lourenço Bernardino €38.40→€19.20 (extra Monday leg removed), Laura Mendes study
  €86.40→€108, Maria Clara study €96→€120, plus the two stale-fee corrections noted above.
- ~~Both reconciliation branches awaiting review.~~ RESOLVED 2026-09-24: all five merged
  (#37 #38 #39 #40 #41; #36 closed as superseded). `staging` HEAD `5602c75`, deployed to
  dev, **no PRs open**. dev is clean and current. Verified at three levels rather than on a
  green check: the bundle carries the generated quarter-hour picker
  (`D2(13,19).filter(t=>t>="13:30")` with `[0,15,30,45]`), the eventService status fix
  (`"confirmed","active"`), and `toLowerCase`; and the deployed Cloud Function was tested
  behaviourally — a 1-day study-room sub went €24 → €48 on adding a day and back to €24 on
  removing it, record restored identically. Before the fix it would have stayed at €24.
  Worth remembering for next time: an open PR's preview deploy can land *after* a `staging`
  push on that shared project and overwrite it — check which ran last, not which merged last.
- **João Lopes (João Duarte Silva Lopes): CANCELLED, settled.** He appears in
  studyroom.pdf (Wed+Fri) and on the September attendance list, which briefly looked like a
  conflict — but Renato confirmed 2026-09-23 that he dropped out. The PDF simply predates his
  2026-09-22 withdrawal. Both subs were reverted to their exact pre-session state (status,
  cancelledAt, and days back to Wed+Fri 16:00). **Do not "fix" this again** from the sheets —
  the sheets are stale for him, not dev.
- ~~Three worktrees are live.~~ RESOLVED 2026-09-24: all removed, including the stale
  pre-existing `status-cleanup` one. Every branch was confirmed pushed and identical to
  origin first, so nothing was lost. `git worktree list` shows only the main checkout.

- **Open worktree `.claude/worktrees/subscription-personal-data`** (branch
  `agent/subscription-personal-data`, off `staging`) — one unpushed commit, no PR, not
  deployed. Remove it once the work lands or is abandoned. Note this breaks the
  "deliberately clean slate" the 2026-09-22 checkpoint describes, on purpose.
- **Deploy order with `agent/flat-gross-reconciliation` matters, and is settled:** this
  branch goes **first**, that one second. This branch touches no functions/rules/infra, so
  its `kidclub-dev` deploy syncs functions at staging's current state — which means
  deploying it *after* that branch would silently revert that branch's `billing.ts` on the
  shared dev project. (This is the known shared-`kidclub-dev` collision in the Backlog
  below, in its overwrite form rather than its delete-refusal form.) Deploying it first is
  neutral. Whichever merges to `staging` second should also expect a **STATUS.md
  conflict** — both branches rewrote overlapping sections of this file.
- **`discountRecalc.ts:148,180` still reads `sub.schoolName` and nobody owns it.** Until
  that moves to the child record, the subscription mirror has to keep being written.
- **Prod is running billing code ~32 commits behind `staging`.** Not broken — it's the old,
  working pipeline — but every fix from the dev test pass above (including the leg-collision
  bug that halves transport gross) is **absent from prod**. Prod has been pinned to
  `b415ef3` since the accidental-deploy incident.
- **The prod backfill will move real money numbers.** See Next step #1. Do not run it
  casually to "see what happens" — it recomputes every family.
- **`kidclub-dev` billing/email flows now throw by design** (PR #19). If a future session
  finds Vendus/EasyPay/Gmail failing on dev, that is the guard working, not a regression.
- **The 2026-09-20 prod IAM grant exists only as a scratchpad patch** (Next step #4).
- **Two orphaned worktree directories were found and deleted** on 2026-09-22 — one dating to
  **July 31** — both holding `.env.production`. `git worktree list` could not see them
  (their `.git` admin dirs were gone), so `git worktree prune` would never have cleared
  them. If worktrees get abandoned again, that is the failure mode: invisible to git,
  holding prod config. This is the second time; root CLAUDE.md already warns about it.
- Carried over, unverified since: **José Eduardo and the two Mogo siblings may still be
  under-billed in prod** from the older double-discount bug — code fix is live, their
  records were never recomputed. Worth re-checking as part of the data pass, but note the
  new pipeline changes how those amounts are derived anyway.
- Carried over: **the old timezone bug likely corrupted other families' exclusion dates**
  before it was fixed. `excludedDates` no longer exists in the new model, so this is now a
  *historical data* question, not a live one — relevant to the data pass.

## Backlog — bigger features surfaced but not started
- **Shared custody: one child, two parents, alternating weeks** (surfaced 2026-10-17, parked by Renato
  2026-10-25). Design only: no code, no branch, nothing in prod.

  **The case.** One child so far (Renato knows which family; not recorded here). The parents are divorced and
  have the child on alternating weeks. On their own weeks each parent manages everything (absences, the
  schedule) and pays for those days. **The admin decides who gets each week, not the parents.** Each parent
  wants their own bill, an invoice with their own NIF, and to pay separately. The enrollment fee and insurance
  are split between them.

  **Why the platform can't do it today.** Everything assumes one owner per family:
  - `Family.primaryContact` is one login, one email, one NIF (`packages/shared/models/Family.ts`).
  - Billing writes one bill per family per month, `billing/{familyId}_{yyyy-mm}`, addressed to that contact
    (`buildBillingRecord`, `autoCreateBillingSchedule` in `functions/src/kidclub/billing.ts`). The Vendus
    invoice uses the family's NIF.
  - Rules, the Pagamentos page and the payment callables only let `billing.userId` see and pay a bill.
    Children, subscriptions and `reservationEvents` are readable by that one owner only.
  - `setReservationEventStatus` (`functions/src/kidclub/reservationEvents.ts`) lets only the family owner
    change a day.

  **Direction agreed (Renato's model, 2026-10-17):** keep one child with one normal weekly subscription, link a
  second parent, and assign each week to a parent. Considered and dropped: two families with the child
  duplicated (fee and insurance charged twice, two child records, and it relies on the quinzenal pattern, see
  the next entry); one family with a percentage co-payer (doesn't capture who manages which week).
  - **Custody calendar on the child, admin-only:** which parent has the first week, a starting date, the
    weekday the week switches on, and exceptions (holidays, swaps). Parents can see it but not change it.
    Count weeks from the starting date, not by ISO week number: 2026 has 53 ISO weeks, so parity would give one
    parent two weeks in a row at New Year.
  - **Stamp each `reservationEvents` doc with the parent who owns that day** when the server generates it, and
    re-stamp future days when the admin changes the calendar. That one field drives the rest:
    - `setReservationEventStatus` checks "is this your day" instead of "is this your family".
    - Billing: each parent's bill = the child's monthly price × their share of that month's days. Absence
      credits go to whoever's day it was. Enrollment fee and insurance 50/50 (today they're charged once per
      child record, in `computeLineItems`).
    - Calendar: each parent manages their own days and can see whose week it is.
  - **The second parent's own account and family doc is their billing profile** (name, NIF, address, payment
    method). They get that doc at first sign-in, and it already syncs to Vendus. Their share is billed to that
    family, so every bill still has one owner and one NIF. The invoice NIF, payment method, Pagamentos,
    MB WAY/Multibanco/card, months paid in order, and the "Fatura disponível" email then work unchanged.
  - **What has to change:**
    1. Billing builds each parent's share, which means pulling the shared child's subscriptions into the second
       parent's family. The "month already paid → days locked" check in `setReservationEventStatus` must look
       at the bill of the parent who owns the day, not `{event.familyId}_{yyyy-mm}`.
    2. The second parent needs read access to the child, the subscription and their own days, but every rule
       today allows one owner. **This is the risky part:** it's the same class of bug as the 2026-10-16
       enrollment outage. Since #96, parent reads go through `familyService`, and `pnpm test:rules` can cover the
       new query shapes.
    3. Whole-schedule actions affect both parents' weeks: changing the weekly days, cancelling, a new
       enrollment. Today parents edit the subscription directly (`updateDoc` on `studyroom` in
       `StudySubscriptionDetailPage.tsx`). Proposed: admin-only for shared children.
    4. An admin screen on the child: link the second parent by email, set the weeks and exceptions, and preview
       the coming months.
    5. FinHub: a family's monthly bill can then carry a share of another family's child. Add a Cross-App Data
       Contracts entry to the root `CLAUDE.md` when this ships.
  - **Suggested PRs into `staging`:** (1) custody calendar, day stamping and the admin screen, with nothing
    parents can see; (2) split billing, which is what the parents are asking for; (3) the second parent manages
    their own days.

  **Open decisions for Renato (not answered when parked):**
  - Which weekday does the custody week switch on? Often Friday or Sunday, not Monday.
  - Should whole-schedule changes be admin-only for shared children? (Proposed: yes.)
  - The absence credit starts at 3 absences in a month. Count per parent, or for the child as a whole?
    (Proposed: per parent, since they pay separately.)
  - Does the child use transport, and does each home have a different address? One subscription holds one set
    of addresses.
  - Not checked: whether the second parent already has an account. If they've signed in, they have an empty
    family of their own and may have added the child to it. A read-only prod check answers this.
  - Worth asking the accountant: if the reason for separate invoices is the IRS deduction, is invoicing to the
    child's NIF enough? (Unverified understanding: with joint custody and alternating residence, the tax
    authority splits a dependent's expenses between both parents.) That would cover the invoices, not the
    separate payments.
- **The "quinzenal" week pattern doesn't follow calendar weeks** (found 2026-10-17 while looking at shared
  custody; not checked against prod data, not acted on). `odd`/`even` count the 1st/3rd vs 2nd/4th
  *occurrence of each weekday in the month* (`packages/shared/models/weekPattern.ts`, copied in
  `functions/src/kidclub/reservationEvents.ts` and `StudyRoomPlannerPage.tsx`). The client pages call it
  "1.ª e 3.ª semanas do mês". Run on October 2026: Mon 5–Wed 7 are `odd` and Thu 8–Fri 9 are `even`, so one
  calendar week is split between the two patterns, and Thu 29–Fri 30 are neither (a 5th occurrence belongs to
  nobody). The count restarts every month. Whether this is a bug depends on what quinzenal parents expect: if
  they read it as "every other week", any quinzenal subscription with days on both sides of the month's first
  weekday gets split weeks. Next step: check prod for subscriptions with `weekPattern` `odd`/`even`, then
  decide whether to change the rule.
- **Billing page refactor — stop clients paying the wrong period** (surfaced 2026-09-24,
  confirmed by Renato as a real incident, not a data glitch): a parent can pay *any* period
  offered to them, including one eleven months out. Mary Pratas (Manuel Oliveira's family)
  paid **2027-08 instead of 2026-09** — €142.80, `paidAt` 2026-09-18, Vendus invoice
  `FR 01P2026/195`. She clicked the last row instead of the first.

  Why this is worse than a single mis-click: the record went `paid` → `invoiced`, which is
  terminal, and `isRecomputable()` only recomputes `pending` or auto-cancelled records — so
  the wrong-period payment is **frozen against every future recompute** and will never
  self-correct. Meanwhile her actual September invoice is still `pending` and will keep being
  rewritten. A real Vendus fiscal document also exists against the wrong period, so unwinding
  it is a credit-note problem, not a Firestore edit.

  Scope, roughly: the payment UI should default to (and probably restrict to) the oldest
  unpaid period rather than presenting all twelve as equal choices; out-of-order payment
  should be either blocked or an explicit, confirmed action. Needs a decision on what to do
  with the one already-wrong record before prod — it is NOT fixable by re-running any
  migration script. Pairs naturally with the "billing record already generated for the current
  period" design question above, since both are about which billing rows may still move.
- **`kidclub-dev` is a shared Firebase project that every branch's `staging` PR deploys a full
  functions sync to** (surfaced 2026-09-21, Renato wants this picked up next). Any branch with
  in-progress functions work that gets deployed to dev directly (not yet merged to `staging`)
  leaves those functions live on the shared project. The next unrelated branch's CI deploy
  then fails, because `firebase deploy` refuses non-interactively to delete a remote function
  missing from the deploying branch's own source — exactly what happened with
  `onBillingPaidEffectiveEvents` from the paused `agent/financial-events-model` branch
  blocking `agent/study-exclusion-validation`'s unrelated deploy. This will keep recurring
  with several branches/worktrees active in parallel (see `git worktree list` — a dozen-plus
  open at once is normal here). Needs a real fix, not a repeated one-off
  `functions:delete` — options roughly: (a) give each in-progress branch its own preview
  Firebase project/channel instead of sharing `kidclub-dev` wholesale, (b) scope CI's deploy
  to `--only functions:<changed-ones>` instead of a full sync so it never considers deleting
  functions it doesn't know about, (c) some convention/discipline around manually-deployed
  test functions being cleaned up before pausing a branch. Not scoped further — flagging as
  the next thing to design, per Renato's explicit instruction.
- **Billing records don't react to a subscription changing mid-cycle** (surfaced 2026-09-21,
  Renato's explicit instruction: "that reveals a problem we haven't addressed — update the
  notes so we can deal with it"). A billing record (`billing/{familyId}_{yyyy-mm}`) is a
  snapshot generated once (`computeLineItems()`) and then edited in place (exclusions,
  status). Nothing re-syncs it when the underlying subscription changes afterward — schedule
  edit, cancellation, price change, discount change. Concretely hit this with Beatriz
  Apóstolo's transport: a parent-submitted cancellation request wiped the live subscription's
  `schedule` to `[]` pending admin review, while September's already-generated billing record
  kept its own cached (now stale) `scheduleDays`/`tripsByDay` — so editing exclusions on that
  record recomputed deductions against a schedule that no longer existed, silently zeroing
  them out. Worked around this one instance by reverting the subscription (see section 6), but
  the general question is unanswered: **what should happen to a billing record already
  generated for the current period when its subscription is edited, cancelled, or has a
  pending change requiring review?** Needs a real design decision — options roughly are (a)
  freeze the record's own cached schedule/price as the source of truth for that period no
  matter what the live subscription later does (probably right for a period already in
  progress), (b) recompute in place when the subscription changes, prorating for the change
  date, or (c) block subscription edits/cancellations from taking effect until the current
  period's billing record is closed/paid. Needs to account for both admin-approved changes and
  client self-service requests (like this cancellation) that sit in a pending-review state.
  Not scoped further than this — flagging as the next thing to design, not started.

  **Audit of pending billing records, done 2026-09-21** (per Renato: a dedicated agent is
  being spun up to design the proper architecture for this whole area — subscription-change
  sync AND the double-discount backfill below — this audit's findings are input for that
  effort, not yet acted on individually):
  - Scanned all 164 pending `billing/*` records for `excludedDates` entries that don't land on
    a real schedule weekday (the symptom of both the timezone-shift bug and the plain
    deduction-math bug, both now fixed in code but not retroactively applied to
    already-computed amounts).
  - **Susete Luis / Beatriz Apóstolo** (`A7OXOljX1W9xrEn5mhP8_2026-09`) — the case that started
    this whole investigation (see section 6). Fully corrected by hand: total **€90** (study
    €24/4 exclusions, transport €6/7 exclusions), subscription's `schedule`/`scheduleDays`/
    `tripsByDay` all restored. Took four manual prod writes to land correctly — two of them got
    silently overwritten by `onTransportBillingSync` firing (with execution delay) off an
    unrelated subscription write and recomputing using whatever `excludedDates` happened to be
    in the record at that moment. **Real finding, separate from the architecture question**:
    `onTransportBillingSync`/`onStudyroomBillingSync` fire on *every* write to a subscription
    doc and immediately recompute that family's whole billing schedule — there is no debounce
    and no ordering guarantee relative to a concurrent manual/admin edit of the same billing
    record. Worth the new agent considering as part of the redesign, not just the "subscription
    changed" case.
  - **Mafalda Raposo Duarte** (`JlqSRknVxyzaJfYP2WiM_2026-09`) — **still under-billed, not yet
    corrected**. Study-room line item: schedule is Tue/Wed/Fri, 5 dates excluded but only 2
    (both Tuesday) are real; stored amount (€35.70) reflects the old pre-fix math (all 5
    counted). Correct amount is **€51** (verified against her transport line item on the same
    record, whose math was already correct and computes exactly that for the same discount
    rate). Under-charged by €15.30 on this one line item. Needs the same kind of backfill as
    the double-discount bug below — good candidate to fix via whatever `backfillBillingSchedules`
    run addresses that one, rather than another one-off hand patch.
  - Diogo Mogo, Bernardo Mogo, José Eduardo (all transport, `nnBmdqT7MEL3tNeTQqbM_2026-09` /
    `zsKcaaic4P5nhDP6Z2Ms_2026-09`) — each has one stray `2026-09-06` (Sunday) in
    `excludedDates` alongside a legitimate ~7-day absence block on real schedule days.
    Confirmed harmless: transport's deduction math already correctly ignores non-schedule-day
    entries, so it's a €0-impact data oddity, not a bug instance. No action needed.
  - **Unrelated oddity spotted in passing, flagging only**: José Eduardo's line item title
    lists his schedule days twice (`"2ª, 3ª, 4ª, 5ª, 6ª, 3ª, 4ª, 5ª, 6ª"`) and his gross (€216)
    looks too high for a 5-day/week schedule at the standard rate — possibly a duplicate
    schedule-entry bug on his subscription doc. Not investigated further, not part of this
    audit's scope, just noted so it isn't lost.
- **Discount model rework** (surfaced 2026-09-20): live discount logic is flat-%-off-gross;
  confirmed intended design is marginal/per-unit (multi-trip: only the 2nd+ trip in a day is
  discounted; sibling: only the 2nd+ enrolled child is discounted; school/manual discounts
  stay flat on the resulting sum). Touches `discountRecalc.ts`, `billing.ts`, and the
  `AppliedDiscount` display model across several admin/client pages. Needs its own scoping
  pass before implementation — see "Currently working on" #2 above for the full spec and
  worked examples.
- **Transport Route Planner rework** (surfaced 2026-09-20, no prior note found anywhere in
  this repo's docs or memory before now): `TransportPlannerPage.tsx` currently owns route
  planning AND used to be the only source of driver/electricity cost for the Financial
  Summary page (now decoupled, see above). The planner itself hasn't been touched — it's a
  large (2300+ line) page that still needs a proper look: `transportRoutes` was completely
  empty in prod (nobody had ever saved a route plan), which is how the driver-cost blind spot
  happened in the first place. Worth a dedicated pass to figure out why it's never been used,
  whether it should feed anything else now that Financial Summary doesn't depend on it, and
  whether its own cost-estimate model (`driverRatePerHour`, `consumptionPer100km`,
  `electricityPricePerKwh`) is still the right shape for actual route planning. Not scoped
  further than this — flagging as a known future feature, not a plan.
