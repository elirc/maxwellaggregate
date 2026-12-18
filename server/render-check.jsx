// Run the React views against real computed ledger data: the demo, an empty business, and a ledger
// saved before round 2 (the frozen fixture, normalized as the server serves it). Every failure is
// collected and reported together.
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { demo } from './demo.js'
import { validate, blank, normalize } from '../src/ledger.js'
import { Context } from '../src/ui.jsx'
import Dashboard from '../src/Dashboard.jsx'
import { Trade, Detail } from '../src/Trade.jsx'
import { History, Inventory, Directory, Item, Edit, Reports, Settings } from '../src/Pages.jsx'
import { Statement, ContactPayment, Expenses, Expense, Daybook } from '../src/Pages.jsx'
import Help from '../src/Help.jsx'

const fixture = normalize(JSON.parse(readFileSync('server/fixtures/v1-backup.json', 'utf8')))
let count = 0
const failures = []
for (const [name, db] of [
  ['demo', demo()],
  ['empty', blank()],
  ['pre-round-2', fixture],
]) {
  const ledger = validate(db)
  const traded = db.entries.length > 0
  function render(node, label, absent = []) {
    const where = `${name}: ${node.type.name || node.type}${node.props.type ? ' ' + node.props.type : ''}${node.props.page ? ' ' + node.props.page : ''}${node.props.kind ? ' ' + node.props.kind : ''}`
    let text
    try {
      text = renderToStaticMarkup(
        <Context.Provider value={{ db, ...ledger, theme: 'light', setTheme() {}, workspace: 'business' }}>
          {node}
        </Context.Provider>,
      )
    } catch (error) {
      failures.push(`${where} threw ${error.stack.split('\n').slice(0, 3).join(' | ')}`)
      return
    }
    for (const want of [label].flat()) if (!text.includes(want)) failures.push(`${where}: "${want}" missing`)
    for (const bad of [/NaN|undefined|Infinity|Invalid Date/, ...absent].flat()) {
      const hit = typeof bad === 'string' ? text.includes(bad) && bad : bad.exec(text)?.[0]
      if (hit) failures.push(`${where}: unexpected "${hit}"`)
    }
    count++
  }
  const sale = ledger.rows.find((r) => r.type === 'Sale'),
    transfer = ledger.rows.find((r) => r.type === 'Transfer'),
    buyer = db.contacts.find((c) => c.role === 'Buyer'),
    stocked = ledger.stock.find((p) => p.qty > 0)
  render(<Dashboard />, traded ? '24,850' : 'Record a purchase')
  if (traded) render(<Dashboard />, 'Outstanding')
  render(<Dashboard />, traded ? 'Top this month' : 'Getting started')
  render(<Dashboard />, traded ? 'Restock' : 'Getting started')
  render(<Inventory />, traded ? ['Warehouses', 'Days of cover', 'At last selling price'] : 'Warehouses')
  render(<Trade type="Purchase" />, 'Supplier')
  render(<Trade type="Sale" />, 'Buyer')
  render(<Trade type="Transfer" />, 'To warehouse')
  render(<Trade type="Loss" />, 'Record loss')
  render(<History page="Transactions" />, 'Transactions')
  render(<History page="Sales" />, 'Average price')
  render(<Directory page="Suppliers" />, 'Suppliers')
  render(<Directory page="Buyers" />, 'Buyers owe you')
  render(<Reports />, traded ? ['Performance by product', 'Prices per kg'] : 'No trades or expenses')
  render(<Reports />, db.entries.length ? 'Ageing of debts' : 'No trades or expenses')
  render(<Settings />, 'Business profile')
  render(<Settings />, ['Version history', 'Automatic backups'])
  render(<Expenses />, 'is entered on that trade, not here')
  render(<Expense />, 'Category')
  if (ledger.expenses.length) render(<Expense item={ledger.expenses[0]} />, ledger.expenses[0].category)
  render(<Daybook />, 'New debts')
  render(<Help />, '₦202,650')
  if (traded) render(<Dashboard />, 'Net profit this month')
  render(<Edit kind="Buyer" />, ['Buyer name', 'Credit limit'])
  render(<Edit kind="Product" />, 'Usual unit')
  if (traded) {
    render(<Detail row={ledger.rows[0]} />, 'Record similar')
    render(<Detail row={sale} />, ['Taken from these purchases', 'Sales receipt', 'Print waybill', 'Record similar'])
    render(<Detail row={transfer} />, 'Waybill')
    render(<Item item={ledger.stock[0]} />, ['Stock by batch', 'Days of stock left'])
    render(<Item item={db.contacts[0]} />, 'Transaction history')
    render(<Item item={buyer} />, 'Statement')
    render(<Statement item={buyer} />, 'Owes you')
    render(<ContactPayment item={buyer} />, 'Owes you')
    render(<Edit kind="Product" item={db.products[0]} />, 'Delete product')
    render(<Trade type="Sale" copy={db.entries.find((e) => e.type === 'Sale')} />, 'Available at')
    render(<Trade type="Sale" product={stocked.id} />, 'Use all available')
    render(<Trade type="Sale" copy={{ ...db.entries.find((e) => e.type === 'Sale'), unit: 'kg', units: 2e12 }} />, 'The quantity can be at most')
    render(<Reports />, ['Profit and loss', 'Paid out (suppliers, transport, expenses)'])
  }
  if (traded) render(<Inventory />, 'Kaduna Depot → Kano Central')
}
if (failures.length) {
  console.error(failures.length + ' React view checks failed:\n' + failures.join('\n'))
  process.exit(1)
}
console.log(count + ' React view checks passed')
