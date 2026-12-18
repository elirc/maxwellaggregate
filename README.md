# CropLedger

CropLedger is a local agricultural trading ledger for a single operator in Nigeria. It records transactions and payments. It does not move money or place orders.

## Start the packaged app

1. Extract CropLedger.zip into a permanent, writable folder. Use Node.js 22.13 or newer.
2. On Windows, double-click **Start CropLedger.cmd**. On other systems run `node CropLedger.cjs` from the extracted folder.
3. Open [CropLedger](http://127.0.0.1:5397) in a browser on that computer. Keep the server window open during use. Press Ctrl+C to stop it.

All scripts, fonts and images are local. Once Node.js is installed the packaged app can run without internet. An experimental SQLite warning is normal on Node 22.

## First day

- Explore the fictional sample records in **Demo workspace**. Select the business name at the bottom of the sidebar and choose **My business** to begin a separate ledger. Settings also has a switch.
- In Settings, enter your business name, phone, address and bank or payment details (printed on receipts and statements), and choose a Light, Dark or Match this device appearance. In Warehouse, rename the main warehouse and add other locations if needed.
- Record a purchase for each incoming product and supplier. Add new suppliers and products in the form. For opening stock, enter the original date and cost for the stock still on hand. These entries count as purchases on their dates.
- Select bags and enter the weight of one bag in whole kilograms, or trade in kilograms or tonnes. The price is per selected unit. For example, ten 50 kg bags at ₦30,000 per bag add 500 kg of stock and ₦300,000 in purchases. A product can remember its usual unit and bag weight so new trades start with them, and the price field shows the last price paid or charged per kg for that product.
- Record a sale against a specific warehouse. Open the sale to see which supplier batches it used. Open a product for current warehouse balances by batch and its price trend. Transfers move stock across locations. Record spoilage or shrinkage as a loss.
- Open a transaction to add a payment, correct a mistake, or print it: a sales receipt (with your bank details) or purchase voucher, and a waybill without prices for the driver to carry. Printed documents omit private notes, profit, transport and supplier sourcing.
- Give a purchase or sale a **due date**, or set payment terms (days) on a supplier or buyer so new trades get one automatically. Unpaid trades past their due date are **overdue**: they come first in Notifications and have their own list in Reports. A buyer can also have a credit limit; the sale form warns when a sale would go over it, but never blocks it.
- Record running costs (labour and loading, rent and storage, levies and market fees, fumigation, fuel, wages, bags, phone and data) on the **Expenses** page. Transport on a particular purchase or sale stays on that trade.
- The Dashboard shows sales, purchases, gross profit and net profit for this month so far, each compared with the same days of last month, plus Today (opens the Day book), Cash this month, Overdue, Outstanding, Low stock and Top this month cards. Warehouse shows stock value, days of cover, the age of the oldest batch and reorder suggestions. Transaction tables can be sorted by column and show 12, 25, 50 or 100 rows per page. Reports use your selected dates. CSV exports include the filtered records, even across multiple pages.
- **Reports** show, for any period: a profit and loss statement (sales, cost of goods sold, transport, gross profit, losses, expenses by category, net profit), cash collected and paid out, a 12-month trend chart and table, best buyers and main suppliers, stock movement per product (opening, bought, sold, lost, closing), prices per kg, unpaid trades, overdue trades and ageing of debts (0–30, 31–60, 61–90, over 90 days). Each summary table has its own **Export summary** CSV, and the printed report carries your business name, the period and the print date.
- The **Day book** (account menu, or Reports) shows one day or one week at a glance: trades, payments received and made, expenses, kilograms bought and sold, cash in and out, and new debts. It prints.
- Open a supplier or buyer for an account statement with a running balance for all time, this year, the last 90 days or this month (printable, or as CSV), or record one payment that is split across their open trades, oldest first.
- While recording a sale, transfer or loss, the form shows how much can be taken from that warehouse on that date without breaking later entries, with a **Use all available** shortcut and, for sales, an estimated cost (oldest stock first) and gross profit. Open any transaction and choose **Record similar** to start a new one from it.
- Unused products, contacts and warehouses can be deleted from their Edit dialog. Items that transactions still use cannot be deleted. When a save is refused, the message names the problem in plain words, for example which product would run short and where.
- After each save a notice offers **Undo**. Settings lists recent saved versions so you can restore an earlier state, and the demo workspace can be reset to fresh sample data. Press Ctrl+K or / to search products, people, trades and expenses (by name or by amount), and ? for the guide. The browser Back button closes an open dialog first.
- **Help & guide** explains every part in plain language with worked examples (bags and tonnes, oldest-stock-first costing, net profit, due dates, days of cover), a glossary and common questions.

## Accounting assumptions

Prices are in Nigerian naira. The app calculates with integer kobo and grams and uses West Africa Time. Transactions on the same date follow entry order. Historical corrections recalculate later allocations. The app rejects any change that would make stock negative at any point.

The oldest available purchase is used first in each warehouse (FIFO). A transfer retains the original purchase cost and supplier. This is an allocation assumption, so keep physical dispatch in FIFO order if you need the batch links to match the actual goods shipped. Transport is treated as an expense paid by the business. Inbound transport increases batch cost. Gross profit equals sales less FIFO cost and outbound transport. Net profit equals gross profit less stock losses at cost and the operating expenses you record. Cash figures count payments on their own dates, expenses on their dates and transport on the date of its trade. Amounts paid or owed only reflect the counterparty's invoice. Taxes are not calculated.

## Protect the records

The SQLite file is `data/ledger.sqlite` under the folder where the app runs. Keep this folder private and download regular JSON backups under Settings. Backups include business contacts, trades, payments and expenses. Store them securely on another device.

The server also writes an automatic backup of each workspace on start and after the first save of each day, to `data/backups/<workspace>-YYYY-MM-DD.json`. It keeps 14 daily and 12 monthly copies. Settings lists them and shows the folder. They are on the same computer, so they do not replace copies on another device. To use one, choose **Restore from backup…** in Settings and pick the file. Restore replaces the current workspace after confirmation. Moving just the app to another computer starts an empty business. Move data using the backup feature.

This edition listens only on the local computer. Anyone with access to that computer can use it. It has no account authentication, cloud sync or online sharing. Keep it off public networks. It saves a whole workspace with version checks and a 20 MB request limit. The database also keeps up to 50 earlier versions of each workspace (at most about 200 MB in total, always at least the newest 5) for Undo and version history. Restoring a version adds a new version, so it can itself be undone. Refresh if another tab has saved a change. For upgrades, keep your existing data folder and back up before replacing any files. Older data files and backups load unchanged; newer optional fields (expenses, due dates, payment terms, credit limits, product units, bank details) start empty.

## Working with the source project

Use Node.js 22.13+ and run `npm install`. Run `npm run dev` for local development with frontend rebuilds. Refresh after changes. Restart after server edits. Run `npm test` to check calculations, SQLite persistence, version history, the API and React rendering. See `docs/` for the record of the latest review and improvement pass. Run `npm run build` and `npm start` for the built app. The build also writes a standalone Node distribution to `release`. Keep live data out of that directory. Use PORT and DATA_DIR environment variables to change the port or storage location.
