# CropLedger

CropLedger is a local agricultural trading ledger for a single operator in Nigeria. It records transactions and payments. It does not move money or place orders.

## Start the packaged app

1. Extract CropLedger.zip into a permanent, writable folder. Use Node.js 22.13 or newer.
2. On Windows, double-click **Start CropLedger.cmd**. On other systems run `node CropLedger.cjs` from the extracted folder.
3. Open [CropLedger](http://127.0.0.1:5397) in a browser on that computer. Keep the server window open during use. Press Ctrl+C to stop it.

All scripts, fonts and images are local. Once Node.js is installed the packaged app can run without internet. An experimental SQLite warning is normal on Node 22.

## First day

- Explore the fictional sample records in **Demo workspace**. Select the business name at the bottom of the sidebar and choose **My business** to begin a separate ledger. Settings also has a switch.
- Change your name, phone and business details in Settings. In Warehouse, rename the main warehouse and add other locations if needed.
- Record a purchase for each incoming product and supplier. Add new suppliers and products in the form. For opening stock, enter the original date and cost for the stock still on hand. These entries count as purchases on their dates.
- Select bags and enter the weight of one bag in whole kilograms, or trade in kilograms or tonnes. The price is per selected unit. For example, ten 50 kg bags at ₦30,000 per bag add 500 kg of stock and ₦300,000 in purchases.
- Record a sale against a specific warehouse. Open the sale to see which supplier batches it used. Open a product for current warehouse balances by batch. Transfers move stock across locations. Record spoilage or shrinkage as a loss.
- Open a transaction to add a payment, correct a mistake, or print a receipt. Printed receipts omit private notes, profit, transport and supplier sourcing. Notifications list outstanding balances and low stock.
- Dashboard financial totals are month to date compared with the previous full month. Warehouse quantities are current. Reports use your selected dates. CSV exports include the filtered records, even across multiple pages.
- Open a supplier or buyer for an account statement with a running balance (printable), or record one payment that is split across their open trades, oldest first. Reports also show aging of balances (0–30, 31–60, 61–90, over 90 days) and average buy and sell prices per kg.
- While recording a sale, transfer or loss, the form shows how much can be taken from that warehouse on that date without breaking later entries, with a **Use all available** shortcut and, for sales, an estimated FIFO cost and gross profit. Open any transaction and choose **Record similar** to start a new one from it.
- Unused products, contacts and warehouses can be deleted from their Edit dialog. Items that transactions still use cannot be deleted.
- After each save a notice offers **Undo**. Settings lists recent saved versions so you can restore an earlier state, and the demo workspace can be reset to fresh sample data. Press Ctrl+K or / to search and ? for help and shortcuts.

## Accounting assumptions

Prices are in Nigerian naira. The app calculates with integer kobo and grams and uses West Africa Time. Transactions on the same date follow entry order. Historical corrections recalculate later allocations. The app rejects any change that would make stock negative at any point.

The oldest available purchase is used first in each warehouse (FIFO). A transfer retains the original purchase cost and supplier. This is an allocation assumption, so keep physical dispatch in FIFO order if you need the batch links to match the actual goods shipped. Transport is treated as an expense paid by the business. Inbound transport increases batch cost. Gross profit equals sales less FIFO cost and outbound transport. Losses appear separately. Amounts paid or owed only reflect the counterparty's invoice. This ledger excludes other operating costs and taxes.

## Protect the records

The SQLite file is `data/ledger.sqlite` under the folder where the app runs. Keep this folder private and download regular JSON backups under Settings. Backups include business contacts and financial records. Store them securely on another device. Restore replaces the current workspace after confirmation. Moving just the app to another computer starts an empty business. Move data using the backup feature.

This edition listens only on the local computer. Anyone with access to that computer can use it. It has no account authentication, cloud sync or online sharing. Keep it off public networks. It saves a whole workspace with version checks and a 20 MB request limit. The database also keeps up to 50 earlier versions of each workspace (at most about 200 MB in total, always at least the newest 5) for Undo and version history. Restoring a version adds a new version, so it can itself be undone. Refresh if another tab has saved a change. For upgrades, keep your existing data folder and back up before replacing any files.

## Working with the source project

Use Node.js 22.13+ and run `npm install`. Run `npm run dev` for local development with frontend rebuilds. Refresh after changes. Restart after server edits. Run `npm test` to check calculations, SQLite persistence, version history, the API and React rendering. See `docs/` for the record of the latest review and improvement pass. Run `npm run build` and `npm start` for the built app. The build also writes a standalone Node distribution to `release`. Keep live data out of that directory. Use PORT and DATA_DIR environment variables to change the port or storage location.
