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
  }
}
console.log(count + ' React view checks passed')
