# STATUS — FinHub (Strata)

> Read this first when you start a session on this app. Update it before you sign off, even mid-task.

**Last updated:** 2026-12-02 (calendar: bank vs plan balances, early/late payments, already-in-book flags; all merged to staging, tested by Renato on dev)

## 2026-12-02: calendar balances from the statements alone (merged, #224, #225; tested on dev)
- **Two balances side by side** (`bankBalances`, `withBankAndPlan` in utils/financialCalendar.ts): *bank* = each statement's opening balance + its lines, end of day, on the day's last row (nothing FinHub expected goes into it); after the last statement it carries on with what's expected. *plan* = the planned amounts as planned (missing ones too), the bank's for unplanned movements, restarting from the bank's balance each month. Amber where they differ.
- A statement whose lines don't add up to its closing balance shows an amber "don't add up" box with the gap.
- **Accounts with statements show the bank's balance everywhere** (TreasuryContext `bankAccounts`: newest statement's closing at its last line). The stored `balance` stays for accounts without statements and for the writes. Committing a statement now sets the balance to the newest statement's closing, and an older one (December after January) changes nothing; before, it added the statement's net whatever its date (Noisy Source's stored balance is ~€24.5k for that reason, now unused).
- **Payments made early or late** (#224): after the ±7 days match, an unmatched item takes a movement up to 45 days away sharing a word with its name, or with the exact amount in cents; it shows in the month paid, "due 11/01, paid early". Matched items keep `expected` ("planned €X" when different).
- **Atlas imports flag what's already in the book** (`utils/alreadyInBook.ts`): same terms → unticked, "Already in FinHub"; other terms → what differs. Atlas #433 leaves them out before proposing.
- Verified 2/12: Noisy Source January runs €16,041.65 → €1,107.46, matching the BPI statement.
- Next: Atlas is importing the whole year (payslips, statements); after that, check each month for the "don't add up" box and the plan/bank gaps; the €345 AT payment on 7/01 (ref 164 835 449 536 739) is unidentified.

## 2026-11-30: the bank is the truth up to the last statement
- `withActuals` (utils/financialCalendar.ts): per company, up to its last bank movement the statements are the truth. An expected item they don't show is `missing` ("not on the bank", struck through, out of the totals and the balance); every movement nothing expected shows as itself (kind `bank`, "Other bank movements"). After the last statement: projected. A movement with no company takes its account's.
- Every expected money item (subscriptions, loans, client payments, projected pay) now reads "projected" until matched; stored payslips don't.

## 2026-11-29, evening: calendar without the scrolling; one company picker; "Income"
- The calendar shows the year as 12 month tiles (net and end balance, in/out bars); the picked month (this month by default) shows in full below, with ‹ › to move. The kind switches and the totals sit in one compact bar.
- The calendar follows the company picked in the top bar (its own picker is gone).
- "Personal Income" is "Income" (the page, the totals, the form). Its form still offers the personal entities only: the IRS estimate is built from that list.

## In progress (2026-11-29, morning): calendar by month, breakdowns (branch `agent/finhub-calendar-months`)
- Financial calendar grouped in **month cards** (`calendarMonths`, utils/financialCalendar.ts): header with in, out, the balance at the month's end, an in/out bar, money by kind and the net, and how many items are still projected. This month opens by default (every month for the windows ahead); Expand all / Collapse all.
- **Summed lines open into their breakdown** (`CalendarItem.parts`): Social Security per person (withheld and employer), IRS withheld per person, meal cards per person; a stored payslip's taxes split into withheld and the employer's. When the bank paid a different amount, it says so under the breakdown.
- `ProjectedPay` gained `employeeSs` / `employerSs` (additive).

## In progress (2026-11-29, night): connecting the dots with the bank (branch `agent/finhub-actuals`)
- Projected payroll as the bank pays it: salaries one per person; **Social Security** (employee + employer) and **IRS withheld** one line each per company and due date; **Meal cards** one line per company and pay date.
- December's taxes (paid 20 January) are projected too: the calendars ask `projectedPayroll` for the month before the contract's first version (`monthBefore`), at that version's terms.
- Once the statements are in, `withActuals` (utils/financialCalendar.ts) matches each money item to its bank movement (same company, same direction, amount within 3% or €1, date within 7 days, closest; each movement once): the item takes the real date and amount and shows **on the bank** (a link when the movement has its document). Nothing is written: it's worked out on every view. Atlas only imports the statements.
- Not yet: stored payslips' tax lines are still one per person (IRS and SS together), so they won't match the bank's per-company payments.

## In progress (2026-11-29): support documents (branch `agent/finhub-support-docs`)
- Every income/expense bank movement needs a document; one without shows **No support document** in the ledger and counts as undocumented (Support Documents page, with totals). Transfers, loan payments and payroll don't need one.
- `supportDocuments` collection: the accountant's requested movements, found (Drive link, required) or missing. Atlas proposes `supportDocs` + `supportRequest` on an import; "Record these" writes them and links the matching bank movement (same amount, ±5 days, the company's). On the page he can paste a Drive link for a missing one.
- Financial calendar: projected items say "projected, no document".
- Rules tests added, **not run here**: run `pnpm test:rules:finhub`.
- Atlas side: `finhub_support_documents` (Atlas #415: finds, copies into Drive's "Support documents/YEAR/MONTH" on one OK, sends) and the "Find support documents" skill.

## In progress (2026-11-29): the whole year in the calendars (branch `agent/finhub-year-calendar`)
- Financial calendar opens on "This year" (1 Jan to 31 Dec, the past included); the forward windows stay.
- The balance starts from the accounts' `balance` on their `lastReconciledDate` (the opening balance Atlas set up, until the statements come in) and runs through every movement after it, including those before the window: the header shows that figure and date, today's balance and the year end.
- Salaries for months without a payslip are projected from the employment contracts (`projectedPayroll` in `utils/financeMath.ts`): net to the bank, the meal card load, and IRS + Social Security on the 20th of the next month. The owner's pay (`isOwnerIncome`) also lands in his household. A stored payslip replaces the projection for its month. The payslip calendar shows them as "Projected (no payslip yet)".
- Fixed: inactive subscriptions were still in the calendar; a subscription's money now leaves its `paidByEntityId`.
- Not counted yet: one-off expenses and anything only in the bank statements (that's Atlas's statement pass, the last step).

## In progress (2026-11-27, late): calendar balance + plans from Atlas (branch `agent/finhub-calendar-plans`)
- Financial calendar: a company picker (or All); "balance now" = that company's accounts' `balance`, then the balance after each movement (`withBalance`), in red below zero. Every money item carries its `entityId`.
- Atlas proposes days off and trips (`daysOff[]`, `trips[]` on an import); "Add to the calendar" in From Atlas runs `calendarPlanOf`: weekdays only, days already off kept, the trip's company matched by name.
- Rules: `isValidAtlasImport` allows `daysOff` and `trips` (lists ≤ 20). Rules tests added, **not run here**: run `pnpm test:rules:finhub`.
- Atlas side: `finhub_calendar_plans` in the Atlas repo.

## In progress (2026-11-27, night): days worked from Atlas (branch `agent/finhub-days-worked`, stacked on the paste branch)
- Renato tells Atlas "this week I worked 4 days"; Atlas sends an import with `daysWorked[{contractId, reference, clientName, month, days, mode: add|set}]`; the From Atlas card gets "Add these days", which runs `daysWorkedPlan` (`utils/clientContracts.ts`): adds to (or sets) the month's handover, a new handover replacing the old one (handovers have no update rule), the old one's handover date and invoice number kept.
- Rules: `isValidAtlasImport` allows `daysWorked` (list ≤ 60); rules tests added but **not run here** (no emulator download): run `pnpm test:rules:finhub`.
- Atlas side: `finhub_days_worked` in the Atlas repo.

## In progress (2026-11-27, night): paste past handovers (branch `agent/finhub-paste-handovers`)
- Contracts → a contract's Handovers → "Paste from Malt": paste the order's Invoice tab (copied as text); `parseHandovers` (`utils/clientContracts.ts`) reads month, days and billed amount, takes the year from the contract's start (a month that goes backwards is the next year), hands each month over on the 1st of the next and expects pay `paymentTermsDays` later. Months already there are skipped; a billed amount ≠ days × rate is kept as billed and shown in amber.
- Expected after pasting Renato's three orders: 017436 150/162 days, 26089 120/120, 30557 135/189 (54 left).
- Next: Atlas proposes handovers itself (Malt invoices or the bank's Malt payments), so this stays a fallback.

## In progress (2026-11-27, evening)
- **Client contracts from Atlas** (branch `agent/finhub-client-contracts-import`, stacked on
  `agent/finhub-calendar`): Atlas's `finhub_client_contracts` reads the contracts folder (the
  Malt orders 017436, 26089, 30557) and proposes them; the From Atlas tab lists them and
  "Create these" makes each one not in the book yet (same client and reference), for its entity.
  Rules: an import may carry `clientContracts` (a list, at most 20).

## In progress (2026-11-27, later)
- **Financial Calendar page and trips** (branch `agent/finhub-calendar`, stacked on
  `agent/finhub-client-contracts`): one list of the dates that involve money (days off as spans,
  trips and their per diem, client payments received and projected, salaries, taxes,
  subscriptions, loan instalments), filters per kind, totals in and out; trips with their
  expected costs and per diem (`trips`, with rules). Pure `src/utils/financialCalendar.ts`,
  tested. Atlas side: the "FinHub" Google calendar and the unified calendar card.

## In progress (2026-11-27)
- **Client contracts** (branch `agent/finhub-client-contracts`), new "Client Contracts" page: a
  contract is a pot of days at a daily rate over a period (the Malt contract), with
  renegotiations (new rate, more days, later end, from a month on), monthly handovers (days ×
  rate, paid N days later), and **days off** (`daysOff`: vacations, days off and the client's
  closures, entered here: FinHub is the master of the financial calendar). The projection
  (`src/utils/clientContracts.ts`, tested) counts weekdays minus days off to the day the days
  run out, and warns N months before. Collections `clientContracts`, `contractHandovers`,
  `daysOff`, with rules; **run `pnpm test:rules:finhub` before merging**.
- Next (decided 2026-11-27): FinHub keeps only the financial calendar (days off, trips, money
  dates) and is its master; Atlas writes it to a "FinHub" Google calendar and shows a unified
  calendar of everything on its Dashboard. Then Atlas proposes the contract from its PDF and
  checks each Malt payment against its handover.

## In progress (2026-11-25)
- **What he committed is kept** (branch `agent/finhub-committed`): committing an Atlas import in
  the workbench also writes `committed` on the import (`src/utils/committed.ts`): the items he
  kept, with his edits. Atlas compares it with its proposal and learns from the differences
  (Atlas repo, "capture now" for its learning loop). Rules allow it on commit only. Run
  `pnpm test:rules:finhub` before merging (not runnable in the cloud session).

## Earlier (2026-11-24)
- **Contracts have versions** (branch `agent/finhub-contract-versions`): a contract's terms
  are a list of versions, each from a month on (`src/utils/contractVersions.ts`, tests
  `pnpm --filter finhub test`). Payroll for a month uses the version in force; the top-level
  terms mirror the latest, so old code and old contracts work unchanged (a contract without
  versions has the same terms every month). Editing asks "changes from which month" or "fix a
  mistake in the latest terms"; the Contracts tab shows the terms in force in the selected
  month and a history with Remove. Leave, bonuses and pro-rata months are not versions: they
  go on that month's payslip (Renato was on leave in January 2026, which is why January's
  payslip looked like a different contract).
- **Rules fix in the same PR:** `entityExists` / `accountExists` / `batchExists` looked under
  `users/{id}/...`, but the book is `finhub_books/{id}/...`, so every write that checks one
  (contracts, accounts, statement imports) was refused. Now `finhub_books`.
- **Rules tests not run here** (the emulator can't be downloaded in the cloud session): run
  `pnpm test:rules:finhub` before merging.
- **Next:** Atlas's year pass (`finhub_contracts`, Atlas repo) proposes each person's
  contracts with versions from all the year's payslips; the import commit merges them into
  contracts he already has (the import's months win). Then the monthly imports.
- January 2026's first import (Noisy Source) is in "From Atlas": discard it and re-run after
  the year pass.

## What this is
FinHub's new and only UI: the **Strata Treasury** app Renato generated in Google AI Studio
(repo `noisysource/Finhub`, 2026-11-23), moved here. Decisions (Renato, 2026-11-23):
- **One app.** Strata's screens replace the old FinHub UI (`apps/noisysource/finances`),
  which stays live in the KidClub projects only until this one works, then is removed.
- **FinHub has no AI.** Atlas (repo `noisysource/Atlas`) does the AI work and the reading
  (it already has Drive and Gmail): it reads the documents and **writes the data into
  Firebase**; FinHub reads and shows it. AI costs stay in one place, Atlas's costs panel.
  Atlas also uses the same data to answer money questions.
- What Atlas writes (changed 2026-11-23, once Strata's code showed it already has a review
  workbench): **one import per entity and month**, `finhub_books/{book}/atlas_imports/{id}`,
  holding drafts in the workbench's own shapes: statements with their lines categorised,
  payslips, and the contracts, subscriptions and loans Atlas found. Renato opens one in the
  workbench ("From Atlas" tab → Review in workbench), unticks what's wrong and commits; that
  commit (Strata's own `importDriveGeneratedBundle`) writes the books and marks the import
  applied. Atlas writes nothing else: not entities, not records, and can't delete. One OK in
  Atlas per import, then one commit here.
- **One shared book** for Noisy Source, the household and Noisy Phocus, not one per person.

## How it's built
- App: `apps/noisysource/finhub` (React 19, Vite 8, Tailwind 4, its own Vite config).
  Plain Google sign-in (no Gmail/Drive scopes).
- Data: `finhub_books/noisysource-group/...` in `noisysource-dev` (`FINHUB_BOOK_ID`,
  `src/firebase.ts`). Strata's model and field names are kept: the `userId` field and the
  rules' `{userId}` hold the **book id**, not a person's.
- Rules: the FinHub block at the end of `firebase/noisysource/firestore.rules`. Strata's own
  rules, plus: only that one book; written by `isFinhubUser()` (`admin@noisysource.com`,
  verified); read by them and by Atlas (`isAtlas()`). Atlas can't write yet.
- `src/lib/api.ts`: Strata's old server calls (Gemini parsing, Gmail/Drive scans, AI match
  suggestions) all answer "moved to Atlas". The buttons still exist; they get replaced by
  "what Atlas imported" as the Atlas side is built.
- Site (dev): `https://noisysource-dev-strata.web.app` (its first name, `noisysource-dev-finhub`, was deleted on 2026-11-23 by the Terraform run of #160's merge into `staging`, and Firebase never gives a deleted name back). **Not in prod yet.** No functions.

## Before Renato can test on dev (his, once)
1. After the PR's first deploy creates the site: Firebase console → `noisysource-dev` →
   Authentication → Settings → Authorised domains → add `noisysource-dev-strata.web.app`.
2. Open the site, sign in as `admin@noisysource.com`. In the first screen choose the
   **blank** start, not "Load Sample Portfolio" (that fills the book with a made-up company).
   The entities it creates are placeholders: name them as Atlas will (e.g. "Noisy Source"),
   and add the bank accounts, before opening an import (the workbench needs an entity and an
   account).
3. **Atlas needs its own user in `noisysource-dev`** for FinHub (its house user is in
   `noisysource-prod`): `./apps/noisysource/domotics-bridge/deploy/create-agent-user.sh
   noisysource-dev atlas@kidclub.pt`, then in Atlas `npm run finhub:connect` (Atlas repo). When
   FinHub reaches prod, Atlas's FinHub user moves to `noisysource-prod`.

## Next steps (agreed order, 2026-11-23)
1. ✅ #171: Strata in the monorepo on `noisysource-dev`, no AI, shared book, Atlas reads.
   ✅ Atlas imports inbox: rules for `atlas_imports`, the "From Atlas" tab, the hand-off to the
   workbench and "applied" on commit.
2. **Atlas import** (repo `noisysource/Atlas`): `finhub_inventory` and `finhub_import`, which
   write the imports above. Atlas reads PDFs as text; scans/JPEGs (car invoice, IMT) need image
   reading added to it. Invoices as documents (the Invoice Vault) aren't in an import yet:
   their lines arrive through the statements.
3. Confirming in FinHub; the forecast counts confirmed items (provisional ones shown apart).
   Then decide how the v2 engine (`packages/shared/finhub`, cent-exact matching) sits
   behind these screens.
4. Personal (Renato & Marisa: add her to `isFinhubUser()`) and Noisy Phocus (KidClub
   billing, read-only cross-project).
5. Prod: `noisysource-prod-finhub` in `env/prod.tfvars`, its `.firebaserc` target,
   `.env.nsprod`, the app in `deploy-noisysource-prod.yml`, its authorised domain.

## FinHub MCP and setups (2026-11-25, branch `agent/finhub-mcp`)
- `mcp/finhub`: Claude Code reads the book and proposes (`finhub_read`, `finhub_get`,
  `finhub_propose`); proposals land in "From Atlas", marked "by Claude Code".
- An import can carry a **setup** (entities, accounts with a dated balance, loans): the card
  lists them and **Create these** makes the missing ones, then marks it applied. IBANs are never
  in a proposal: add them in Accounts.
- The AI Studio banner "Create Noisysource & Import 6 Payslips" is gone (it created the wrong
  company, "NOISYSOURCE - LDA", with sample payslips).
- 2026-11-25: the book was wiped (Reset Workspace) to start over from Atlas's proposals.

## Planned (agreed 2026-11-24, after the contracts and month imports are settled)

Each is its own session and its own PR(s); put them on the kanban (FinHub board) when one starts.

1. **FinHub is the source of truth for Atlas.** Before the year pass or a month import,
   Atlas reads the contracts already saved in the book and gives them to the extraction as
   known facts; it proposes only what the payslips change. Merging flips: what Renato saved
   wins over an import's version for the same month (today the import wins,
   `mergeVersions` in `src/utils/contractVersions.ts`). So a correction made once in FinHub
   (14 payments, per-diem rate, part-time hours) sticks, with no need to repeat it to Atlas.
2. **Trips.** Per diems (ajudas de custo) are a fixed daily rate per person (Renato:
   €175.42/day, from the Sep/Oct 2026 payslips: 3 and 4 days) times the days of a trip.
   - The rate becomes a contract term (a version field, like the meal allowance).
   - A trip in the book: who, entity, where, from–to, purpose, calendar event, expected
     flight + hotel + per diem (days × rate), status planned → booked → paid → reconciled.
   - The forecast shows flight/hotel when booked and the per diem in the next salary.
   - Atlas plans it ("plan a trip to Brussels for Renato, 3–6 Dec": calendar event + a trip
     draft for his OK) and reconciles it afterwards (invoices from Gmail, the payslip's
     per-diem line, the bank lines): planned vs real per trip.
   - Rules: Atlas would need to propose trips (like `atlas_imports`, pending until his OK).
3. **A FinHub MCP**: built 2026-11-25 (#178), see "FinHub MCP and setups" above. Decided
   (Renato, 2026-11-24): agents read and write, but every write is a proposal, and the final
   approval is always his, in FinHub.

Facts learnt on the way (2026-11-24): every Noisy Source contract is 14 payments; only
Bernardo gets a separate holiday-subsidy slip (`…_M06P2_…`, a second run); Marisa and
Bernardo are part-time (20h/week); Renato has a meal card (€10.20/day) and a €420 child
voucher; Renato was on leave in January 2026.

## Risky / in flight
- This PR changes `pnpm-lock.yaml` peer entries for other packages (Tailwind 4 brings
  `lightningcss`/`jiti@2`), root `package.json` and `.github/`, so its dev deploy is
  **everything** in both units (the other apps get `staging`'s code).
- Merging changes the rules in `noisysource-prod` too (one rules file): the FinHub block is
  added beside Domotics', nothing of Domotics changes.
- The FinHub rules test (`pnpm test:rules:finhub`) ran on 2026-11-23 with `staging` (#160,
  #168) merged in: it passes, and so do `test:rules:tasks` and `test:rules:domotics` on the
  same rules file (the FinHub block sits after the Tasks and Atlas-gate blocks).
- The original repo `noisysource/Finhub` still has two real payslips in its history
  (`public/assets/aistudio/`). Archive or delete it now that the code lives here.
