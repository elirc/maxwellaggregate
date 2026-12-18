# CropLedger: review and improvement pass (17 Dec 2026)

This report covers one complete review and improvement pass over CropLedger. It reviewed the whole app, fixed bugs, added features and improved the UX and UI. Everything below is committed in this folder's own git repository. The starting point is commit `01dd078` ("Baseline"); see `git log` for each step.

| | Before | After |
|---|---|---|
| Automated tests (`node --test`) | 6 | 30 |
| React render checks (`build.mjs --check`) | 25 | 48 |
| `npm test` wall time on this laptop | ~57 s | ~11 s |
| Source changed | | 17 files, +4,818 / −518 lines |

Accounting rules are unchanged: kobo and gram integers, FIFO per warehouse, transfers keep cost, losses reported separately, West Africa Time. One reviewer compared the rewritten FIFO engine with the original on 6,000 random ledgers, and another test did the same on 1,000. Results were identical in every case, including the error messages.

---

## 1. How the work was done

| Wave | Agents (Opus) | Scope |
|---|---|---|
| 0. Prep | orchestrator | Gave the project its own git repo and committed a baseline. Added `OUT_DIR` / `CHECK_OUT` / `STATIC_DIR` overrides so agents could build, test and run servers side by side. Wrote a shared interface contract covering the API, `insights.js` and `save()`. |
| 1. Build | **S**: server, ledger and data · **F**: feature UI · **U**: app shell, dashboard and visual UX | Ran in parallel, each owning a separate set of files and following the contract. U began with a screenshot audit at 1440, 1024 and 390 px. |
| 2. Verify | **R**: independent correctness review of the full diff · **T**: QA tester driving real user journeys in Chrome (Playwright) and checking figures by hand | Both reported findings only; neither edited code. |
| 3. Fix | **Fix-A**: shell, dialogs and toasts · **Fix-B**: trade form, data and server | Fixed every confirmed finding. Each fix has a browser script, and the scripts were also run against the previous build to show they catch the bug. |
| 4. Regression | **T** again | Re-ran its journeys on the **packaged** `release/` build in a clean folder (see §7). |

---

## 2. Bugs fixed

### Data integrity and calculations
- **Impossible dates crashed validation.** A date such as `2025-13-45` matched the date pattern and then threw a `RangeError` deep inside the code. It now gets the normal "Enter a valid date" message (`src/ledger.js`).
- **Malformed workspaces surfaced as TypeErrors.** A null or wrong-type profile, list or payments field caused a TypeError. It is now rejected with "Invalid ledger format".
- **The server accepted a string `version`.** `"1"` matched SQLite's integer column, so the save succeeded and the next version came back as the string `"11"`. Anything other than a whole number of at least 1 is now rejected with 400 (`server/index.js`).
- **Server errors came back as HTML or empty bodies.** Bad JSON, oversize bodies, unknown routes and 403s now all return JSON `{error}` through an Express 5 error handler.
- **Trade form "available stock" was wrong in two cases:**
  - Editing a transfer whose goods were later sold at the destination showed a false "Only 0 kg available". Its "Use all available" button would then have broken the later sale.
  - A backdated sale was offered today's stock, so "Use all available" proposed a quantity that still failed.

  The new `maxWithdrawal()` in `src/ledger.js` works out how much this entry can take at its own date and place, in entry order, while every later entry still has stock. It is covered by tests, including a randomized check against `validate()`.
- **Known shortfalls were still submitted.** The form now refuses before sending and focuses the quantity field. Errors that named the draft's internal `TX-…` reference now say "this sale" or "this transfer" instead.
- **Money dropped trailing zeros.** ₦2,501.4 now shows as ₦2,501.40; whole amounts stay ₦2,501.
- **The Reports "Outstanding balances" table showed trade totals, not amounts owed.** It now shows Total, Paid and Outstanding, with a totals row.
- **The Trading overview chart dipped below ₦0** between empty and busy months, which looked like negative sales. It now uses a monotone cubic curve (Steffen's method, the same as d3's `curveMonotoneX`).

### Reliability and state
- **Switching workspace during a save, undo or reload could mix workspaces.** A late response could put the other workspace's data in view, and the next save could overwrite that workspace. Late responses are now dropped.
- **Toasts stopped closing on their own** after one toast was dismissed while hovered or focused.
- **The Undo and Reload buttons could not be clicked while a dialog was open.** An open dialog blocks the rest of the page, which affected adding a payment and contact payments. Each dialog now has its own live region and the toast is shown inside it.
- **The Inventory page crashed** when the selected warehouse filter pointed at a warehouse that had been deleted.
- **Dialogs showed stale data after saves.** Detail, product and contact dialogs now re-read their record from the latest data.

### Input and forms
- **Bag quantities were rejected by the browser.** The field had `step=1` with `min=0.001`, so whole numbers of bags were invalid.
- **Scrolling over a number field changed its value**, and fields could not be filled in by the app (needed for "Use all" and "Record similar").
- **Transfers** could end up with the same From and To warehouse.
- **Partial payments** that round to ₦0 are now rejected with a clear message.
- **Restoring a backup:** choosing the same file again after Cancel did nothing. The profile form also did not refresh after a restore.
- **Ctrl+K search lost the first keystrokes** because focus went to the dialog's close button. The same bug broke `autoFocus` in the Edit dialog.
- **Typed input was lost without warning** when a dialog was closed (X, Esc, backdrop, Cancel), replaced by another dialog, or left with the browser's Back button. Closing the tab also gave no warning. See "Discard changes?" in §4.

### Accessibility
- Focus now returns to where it was after a dialog closes, after "Remove payment", and after pressing Esc on a confirm prompt.
- Table rows can be opened with the keyboard and have descriptive labels.
- The backup file picker can be reached with the keyboard.
- The Unit and Payment status selects have accessible labels.
- The toast is always mounted and announced with `aria-live`.
- Added `aria-current` in the navigation and a "Skip to content" link.

---

## 3. New features

| Feature | Where |
|---|---|
| **Undo after every save.** The toast's Undo restores the previous version on the server. | Toast after any save |
| **Version history.** Restore any of the last 50 saved versions (capped at about 200 MB in total, always keeping at least the newest 5). Each version shows a time in WAT and a label, for example "Sale recorded". | Settings → Version history |
| **Reset demo data** | Settings, demo workspace only |
| **Account statement** for each supplier or buyer: trades and payments in date order with a running balance and totals. It prints on its own page without private details. | Supplier/Buyer dialog → Statement, or the icon on a Directory row |
| **Contact payment.** Enter one amount and date; it is split across that contact's open trades, oldest first, with a preview and a "Pay all" shortcut. | Supplier/Buyer dialog → Record/Receive payment |
| **Aging of balances.** Receivables and payables in 0–30 / 31–60 / 61–90 / 90+ day buckets, listed by contact. | Reports |
| **Price insights.** Average buy and sell price per kg, margin per kg, and last prices. | Reports ("Prices per kg") and the product dialog |
| **Trade-form helpers:** date-aware available stock with **Use all available** (keeps bags or tonnes when the amount divides evenly), per-kg equivalent price, estimated FIFO cost and gross profit for sales, "Transfer at least X kg" when a later sale depends on it | Record sale / transfer / loss |
| **Record similar.** Start a new trade prefilled from an existing one. | Transaction detail |
| **Delete unused products, contacts and warehouses**, with an inline confirm. Items in use show how many transactions use them; the last warehouse cannot be deleted. | Edit dialogs |
| **Dashboard: Outstanding card.** Amounts to collect and to pay, with counts, the amount older than 30 days and the top contacts. | Dashboard |
| **Dashboard: Low stock card** with a Restock button | Dashboard |
| **Dashboard: Top this month**, switchable between products and buyers | Dashboard |
| **Getting-started checklist** for an empty business workspace (profile → warehouses → first purchase → first sale), ticked automatically from the data | Dashboard |
| **Grouped notifications:** Low stock / To collect / To pay, with counts and totals, and a numeric badge on the bell | Bell icon |
| **Keyboard:** Ctrl+K or `/` opens search, ↑/↓/Enter move through results, `?` opens help, which lists the shortcuts | Anywhere |
| **Reports presets** (period shortcuts), a date-range subtitle, and a start-after-end error | Reports |
| **Server-down handling:** a boot screen with Retry, and a Reload button when another tab has saved first | — |

## 4. UX and UI improvements
- **"Discard changes?" guard.** It protects every form dialog and covers X, Esc, backdrop, Cancel, opening another dialog, the browser Back button and closing the tab. It does not fire after a successful save or after a sub-form has been cancelled.
- **Phone layouts (≥ 360 px):**
  - transaction tables become two-line rows;
  - other tables keep a sticky first column with a scroll shadow;
  - the statement and outstanding tables keep the essential columns.
  - QA confirmed no horizontal overflow on any page at 390 px.
- **Tablet (1024 px):** fixed metric sparklines overlapping their titles, and the page title wrapping ("Dashboar d").
- **Empty states:** the empty chart now shows a sensible axis instead of ₦0.01 steps, and empty states offer actions.
- **Visual polish:** a spacing scale, focus rings, hover and active states, reduced-motion support, and a "Demo data" chip with matching document titles.
- **Printing:** receipts still leave out notes, profit, transport and source batches. The statement and report have their own print layouts.
- **CSV exports:**
  - FIFO cost and profit are blank for purchases instead of 0.
  - Price and total are blank for transfers and losses.
  - Formula-injection protection is unchanged and was checked.
- **Wording:** "Over 30 days", correct plurals, delete confirmations that mention Undo, and duplicate-name errors that name the duplicate.
- **Search** closes with a single Esc.
- **Transfers** read "From → To" in every table.
- **Second "Add payment"** defaults to today's date and the current balance.

## 5. Server and data
- **New endpoints:**
  - `GET /api/:key/history`
  - `POST /api/:key/restore` with `{version, target}`
  - `POST /api/demo/reset`
  - `PUT` now accepts an optional `label`.
- **Concurrency:** stale versions get 409, and a pruned or unknown target gets 404.
- **Writing history:** each save writes its snapshot in the same transaction as the workspace update (`BEGIN IMMEDIATE`), serializes the ledger only once, and stores the snapshot size so pruning never has to read old snapshots.
- **Migration:** existing `data/ledger.sqlite` files from the earlier version upgrade on first start. The `history` table is created and seeded with the current version. No user action is needed, and older data stays readable.
- **Performance:** `calculate()` builds one ordered queue per warehouse and product instead of filtering and sorting all batches on each withdrawal. The "Insufficient …" message is now built only when it is needed. On the demo ledger, `calculate()` went from about 60 ms to about 2 ms.
- **Demo data** now includes phone numbers, a transfer, a loss, and older unpaid trades, so every screen, including aging, has something to show. Total demo stock is still 24,850 kg.
- **Build:** the `OUT_DIR`, `CHECK_OUT` and `STATIC_DIR` environment overrides allow isolated builds and servers. The default `npm run build` and `npm start` behave as before.

## 6. Tests
- **`server/ledger.test.js`:**
  - FIFO and kobo rounding;
  - malformed shapes and impossible dates;
  - a randomized equivalence test of the new FIFO queue against the old algorithm;
  - `maxWithdrawal` cases: an edited transfer with a later sale, backdated, same-day order, and a random check against `validate`;
  - money formatting.
- **`server/insights.test.js` (new):** aging, statements, price stats, payment allocation and references.
- **`server/api.test.js`:**
  - persistence and workspace isolation;
  - stale-save 409, version type checks, and JSON errors on every failure path;
  - history, restore and reset, including stale (409) and pruned (404) targets;
  - history pruning by count and by size;
  - upgrading old databases.

  Each API test starts its own server on a random port, and the tests run in parallel.
- **`server/render-check.jsx`** renders every page and dialog, new ones included, against the demo and an empty workspace, and checks for `NaN`, `undefined` and `Infinity`.
- **Browser scripts** (Playwright, outside the repo, in the session scratchpad) covered the toast and Undo under dialogs, the discard guard, the main flows, chart overshoot, the trade form, mobile layouts and full QA journeys.

## 7. Verification of the final build

- **Automated gate:** `npm test` passes 30/30 tests and 48 React view checks. `npm run build` succeeds.
- **Release package:** `CropLedger.zip` was rebuilt from `release/` with forward-slash paths so it extracts on any OS. It was extracted to a clean folder and started with `node CropLedger.cjs`. The page loads (200), history is seeded ("Workspace created"), and unknown routes return JSON errors.
- **QA regression on the packaged build (agent T, Chrome, clean data folder):**
  - All 8 bugs T originally reported are confirmed fixed.
  - It found one new regression: the Warehouse page overflowed sideways at 390 px. A screen-reader-only label in the new transfers table was positioned against the page instead of its table. Fixed by containing it in `.scroll` (`src/style.css`).
  - All 9 pages were re-measured at 390 px with no overflow and no page errors.
- **Figures checked by hand in the QA journeys, all matching:**
  - stock and stock value;
  - FIFO cost and profit estimates, including after backdating a purchase;
  - Reports totals and losses at cost;
  - aging buckets;
  - Dashboard percentages;
  - statement running balances;
  - bulk-payment allocation.
- **Behaviour confirmed by QA:**
  - "Use all available" with bags, tonnes, backdated dates and edits;
  - Undo, version restore, demo reset and backup restore;
  - two-tab conflicts;
  - the discard guard (no false prompts);
  - keyboard shortcuts;
  - CSV formula-injection escaping;
  - receipt print privacy.

Remaining minor item from QA: stock-shortfall messages still name the *other* transaction that would run short by its internal reference (e.g. "…for TX-F8CBB6C9"). Opening that transaction shows the same reference, so it can be traced.

## 8. Known limitations and ideas not done
- **No dark theme.** Many colours are hard-coded in the CSS, so a theme would need a full colour-token refactor first. It was left out rather than shipped half done.
- **CSV export of phone numbers.** Spreadsheet apps may still drop leading zeros; the export does not force them to be text.
- **Reports CSV** exports the transactions in the period, not the summary tables.
- **Version history keeps full copies** (not differences), bounded by the 50-version and ~200 MB limits.
- **Authentication and security model unchanged:** still a single-user, localhost-only app with no accounts, as documented in the README.
- **The Warehouse "Transfers and losses" table** scrolls sideways inside its card on phones; it has no two-line row layout like the main transaction tables.
- **Your existing data file was already upgraded.** During review the new server was accidentally started once against `data/ledger.sqlite` in this folder. The only effect was the normal automatic upgrade: the `history` table was created and seeded with each workspace's current version. No records were changed.
