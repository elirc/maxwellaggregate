// Run the React views against real computed ledger data, including the empty business case.
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import assert from 'node:assert/strict'
import { demo } from './demo.js'
import { validate, blank } from '../src/ledger.js'
import { Context } from '../src/ui.jsx'
import Dashboard from '../src/Dashboard.jsx'
import { Trade, Detail } from '../src/Trade.jsx'
import { History, Inventory, Directory, Item, Edit, Reports, Settings } from '../src/Pages.jsx'
import { Statement, ContactPayment } from '../src/Pages.jsx'
let count = 0
for (const db of [demo(), blank()]) {
  const ledger = validate(db)
  function render(node, label) {
    const text = renderToStaticMarkup(
      <Context.Provider value={{ db, ...ledger }}>{node}</Context.Provider>,
    )
    assert.ok(text.includes(label), label + ' missing')
    assert.doesNotMatch(text, /NaN|undefined|Infinity/)
    count++
  }
  render(<Dashboard />, db.entries.length ? '24,850' : 'Record a purchase')
  // Agent U: dashboard panels, onboarding checklist and empty states.
  render(<Dashboard />, 'Outstanding')
  render(<Dashboard />, db.entries.length ? 'Top this month' : 'Getting started')
  render(<Dashboard />, db.entries.length ? 'Restock' : '0 of 4 done')
  render(<Dashboard />, db.entries.length ? 'vs end of last month' : 'No sales recorded yet this month')
  render(<Inventory />, 'Warehouse stock')
  render(<Trade type="Purchase" />, 'Supplier')
  render(<Trade type="Sale" />, 'Buyer')
  render(<Trade type="Transfer" />, 'To warehouse')
  render(<Trade type="Loss" />, 'Record loss')
  render(<History page="Transactions" />, 'Transactions')
  render(<Directory page="Suppliers" />, 'Suppliers')
  render(<Reports />, 'Performance by product')
  render(<Settings />, 'Business profile')
  render(<Edit kind="Buyer" />, 'Buyer name')
  if (db.entries.length) {
    render(<Detail row={ledger.rows[0]} />, 'Source purchases')
    render(<Item item={ledger.stock[0]} />, 'Stock by batch')
    render(<Item item={db.contacts[0]} />, 'Transaction history')
    // Agent F: statements, bulk payments, delete guard, trade helpers.
    const buyer = db.contacts.find((c) => c.role === 'Buyer')
    render(<Statement item={buyer} />, 'Balance to collect')
    render(<ContactPayment item={buyer} />, 'Outstanding')
    render(<Item item={buyer} />, 'Statement')
    render(<Edit kind="Product" item={db.products[0]} />, 'Delete product')
    render(<Detail row={ledger.rows.find((r) => r.type === 'Sale')} />, 'Record similar')
    render(<Trade type="Sale" copy={db.entries.find((e) => e.type === 'Sale')} />, 'Available at')
  }
  // Agent FB: outstanding amounts table and transfer routes.
  render(<Reports />, 'Outstanding balances from this period')
  if (db.entries.length) render(<Inventory />, 'Kaduna Depot → Kano Central')
  render(<Reports />, 'Aging of balances')
  render(<Reports />, 'Prices per kg')
  render(<Settings />, 'Version history')
}
console.log(count + ' React view checks passed')
