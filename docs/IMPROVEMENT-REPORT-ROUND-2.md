# CropLedger: second review and improvement round (18 Dec 2026)

This round followed the 17 Dec pass (`IMPROVEMENT-REPORT.md`). The brief was to improve the whole app, add more content, improve the UI and UX, and test everything. The work is on the `round-2` branch (five commits on top of `e9b9e7a`); `master` is unchanged.

| | Before | After |
|---|---|---|
| Automated tests (`node --test`) | 30 | 55 |
| React render checks (`build.mjs --check`) | 48 | 99, each against demo, empty and old-format data |
| Source changed | | 31 files, +9,926 / −2,825 lines |

Accounting rules are unchanged: integer kobo and grams, oldest stock first (FIFO) per warehouse, transfers keep cost, West Africa Time. Every new field is optional, so existing data files, JSON backups and history snapshots load as before. QA created a ledger with the previous build and opened it with the new package: figures, history and Undo were identical.

## 1. How the work was done

One orchestrator decided what to build and five Opus agents reviewed, built and verified, each owning a separate set of files under a written contract (data model, function signatures, colour tokens, wording).

| Agent | Review lens | Built |
|---|---|---|
| A | Calculation core, server, tests | Data model, analytics, backups, demo data, tests |
| B | Feature code | Trade form, detail and printing, statements, Suppliers/Buyers, history pages |
| C | Visual design in the running app | Colour tokens, dark theme, charts, dashboard, Warehouse, shared tables |
| D | End-to-end QA | No source; three QA rounds and the regression scripts |
| E | Product gaps and accessibility | App shell, Reports, Expenses, Day book, Settings, Help |

Rounds: review (all five, read-only) → build (A, B, C, E in parallel) → cross-review (A on data handling, C on design, E on accessibility, D on the whole build) → fixes → D on the packaged release.

## 2. Bugs fixed

- **Valid edits were refused.** Moving an existing sale, transfer or loss to a later date could be blocked as a stock shortfall (`maxWithdrawal` counted the entry's own old copy).
- **The trade form could freeze.** The available-stock calculation was quadratic: a backdated entry against 2,000 later sales took 38 s on a loaded machine. It is now a single pass (9 ms).
- **Purchase detail double-counted** stock that was transferred and then sold.
- **"Invalid Date" shortfall message** when the date field was empty; **"Use all available" was hidden** when the quantity was empty; a **margin of exactly zero** showed a dash.
- **Notifications added money owed to you and money you owe** into one Overdue total (introduced and fixed within this round).
- **Unknown fields were stored** in the ledger and every history snapshot. Saves now pass through `normalize()`, which drops them.
- **Layout:** contact and product dialogs clipped their tables; dialog actions fell below the fold; long names pushed money columns off screen; amounts wrapped mid-number; receipts printed a third of the way down the page; the report printed its filter controls.
- **Smaller:** avatar initials broke on emoji names; a mistyped page address showed the Dashboard; restoring a backup hid the real reason for a rejection; the payment form could vanish during a save; restoring a version had no Undo.
- **Accessibility:** six text colours failed contrast; several buttons had labels that did not contain their visible text; the search listbox was invalid when empty; heading levels skipped. An axe scan of every page and dialog, both workspaces, light and dark, now reports no violations, and the lowest measured text contrast is 4.87:1.

## 3. New features

| Feature | Where |
|---|---|
| **Expenses** by category, with filters, totals and CSV; feeds **net profit** (gross profit − stock losses − expenses) | Expenses page, Reports, Dashboard |
| **Due dates**, payment terms per contact, **Overdue** badges, filter, notifications and dashboard card | Trade form, tables, bell, Dashboard |
| **Credit limit** per buyer with a warning (never blocks a sale) | Edit buyer, sale form, buyer dialog |
| **Usual unit and bag weight** per product, and the **last price** offered as a starting point | Edit product, trade form |
| **Reports:** profit and loss, cash received and paid out, 12-month trend, best buyers and main suppliers, stock movement, overdue list, a CSV export for each summary | Reports |
| **Day book:** one day or one week of entries, payments, expenses and new debts, printable | Dashboard "Today" card, account menu |
| **Stock health:** value at cost and at last selling price, days of cover, oldest batch age, reorder flag | Warehouse, product dialog |
| **Price trend** chart per product; 12-month value strip on Purchases and Sales | Product dialog, Purchases, Sales |
| **Printable sales receipt, purchase voucher and waybill** with letterhead and bank details; the waybill shows no prices | Transaction detail |
| **Statement** period filter with opening balance, overdue marking and CSV | Supplier/Buyer dialog |
| **Suppliers and Buyers:** tiles and columns for amount owed, overdue, value, last trade, days to pay | Suppliers, Buyers |
| **Dashboard:** Today, Cash this month, Overdue and Net profit cards; month to date compared with the same days of last month | Dashboard |
| **Dark theme** (Light / Dark / Match this device) | Settings → Appearance |
| **Automatic daily backup files** (14 daily and 12 monthly kept) | `data/backups/`, listed in Settings |
| **Help guide** with contents, worked examples, glossary and FAQ | Help & guide |
| **Tables:** sort by date or amount, first/last page, 12–100 rows per page; card layout on phones | All transaction tables |
| **Search** grouped by type; finds amounts and balances | Ctrl+K |
| **Back** closes an open dialog instead of leaving the page | Everywhere |
| **Demo data** over a full season: 8 products, 3 stores, bags and tonnes, expenses, overdue and credit-limit examples | Demo workspace |

## 4. UX and UI

- Every colour now comes from a token; type sizes and weights were reduced to a small scale.
- Numbers use tabular figures and are right-aligned everywhere; summaries show whole naira and details keep kobo.
- An empty workspace shows the checklist rather than cards full of zeros.
- Validation messages name the field and state the limit; the stock message reads "Not enough Maize at Kano Central on … only X kg in stock."
- Phones: 44 px touch targets, full-row taps, no sideways scrolling on any page at 320–390 px.
- Wording follows Nigerian (British) usage: "Ageing of debts", "Supplier / Buyer", "oldest stock first".

## 5. Verification

- `npm test`: 55 of 55 tests and 99 render checks pass; `npm run build` succeeds.
- New tests: every validation rule; each analytics function against a hand-worked season; a property test of available stock for edits that change date, store, product or type; time limits at 5,000 and 20,000 entries; a frozen old-format backup that must always load; oversize body, Host and Origin checks; backup rotation; the demo on about 180 dates.
- QA on the packaged `release/` build in a clean folder: 22 browser scripts run twice, every figure checked against hand calculations, no page errors. Verdict: ready to hand over.

## 6. Known limitations

- With very long names, two Reports tables ("Performance by product", "Best buyers") are cut by about 30 px at 1024 px wide and scroll sideways to show the rest.
- After a two-tab conflict, "Reload latest records" still discards what was typed in the open form; the button now says so.
- One bulk payment appears on a statement as separate lines, one per trade.
- Date fields use the browser's own date format.
- Not tested: backup rotation over real elapsed days, Firefox and Safari, real printers.
- Not built, by decision: CSV import, multi-currency, attachments, recurring trades, saved filters, bulk actions.
- Security model unchanged: single user, this computer only, no accounts.
