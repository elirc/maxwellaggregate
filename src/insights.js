// Pure, browser-safe analytics over calculate(db).rows. Amounts are kobo, quantities grams,
// dates YYYY-MM-DD. Rows arrive newest first; position in that list encodes processing order
// (date, then entry order), so "oldest first" is simply the reversed list.
import { today, money, displayDate, num, day, sum } from './ledger.js'

const DAY = 86400000
const trades = (r) => r.type === 'Purchase' || r.type === 'Sale'
const chronological = (rows) => rows.slice().reverse()
const elapsed = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY)
const bucket = (days) => (days <= 30 ? 0 : days <= 60 ? 1 : days <= 90 ? 2 : 3)

// Kobo per kilogram, rounded half up, exact for any safe-integer value and quantity.
export function perKg(value, grams) {
  if (!grams) return 0
  return Number((BigInt(value) * 2000n + BigInt(grams)) / (2n * BigInt(grams)))
}

// Outstanding balances by age (days since the transaction date) as of `asOf`.
// Receivable = unpaid sales, payable = unpaid purchases. Trades dated after `asOf` are ignored.
export function aging(rows, asOf = today()) {
  const side = () => ({ total: 0, buckets: [0, 0, 0, 0], contacts: [] })
  const result = { receivable: side(), payable: side() }
  const byContact = new Map()
  for (const r of chronological(rows)) {
    if (!trades(r) || r.due <= 0 || r.date > asOf) continue
    const target = r.type === 'Sale' ? result.receivable : result.payable
    const b = bucket(elapsed(r.date, asOf))
    target.total += r.due
    target.buckets[b] += r.due
    let c = byContact.get(r.contact)
    if (!c) {
      c = { contact: r.person, total: 0, buckets: [0, 0, 0, 0], oldest: r.date }
      byContact.set(r.contact, c)
      target.contacts.push(c)
    }
    c.total += r.due
    c.buckets[b] += r.due
    if (r.date < c.oldest) c.oldest = r.date
  }
  for (const s of [result.receivable, result.payable])
    s.contacts.sort(
      (a, b) => b.total - a.total || (a.contact?.name || '').localeCompare(b.contact?.name || ''),
    )
  return result
}

// Account statement for one contact: trades are debits (amount owed rises), payments credits.
// Lines are in date order; on the same date, entry order, with each trade before its own payments.
export function statement(rows, contactId) {
  const lines = []
  let order = 0
  for (const r of chronological(rows)) {
    order++
    if (!trades(r) || r.contact !== contactId) continue
    const qty = num(r.qty / 1000) + ' kg'
    lines.push({
      key: [r.date, order, 0, 0],
      line: {
        date: r.date,
        kind: 'Trade',
        ref: r.ref,
        description: `${r.type} · ${r.item?.name || 'Product'} · ${qty}`,
        debit: r.value,
        credit: 0,
      },
    })
    r.payments.forEach((p, i) =>
      lines.push({
        key: [p.date, order, 1, i],
        line: {
          date: p.date,
          kind: 'Payment',
          ref: r.ref,
          description: (r.type === 'Sale' ? 'Payment received for ' : 'Payment made for ') + r.ref,
          debit: 0,
          credit: p.amount,
        },
      }),
    )
  }
  lines.sort((a, b) => {
    for (let i = 0; i < 4; i++) if (a.key[i] !== b.key[i]) return a.key[i] < b.key[i] ? -1 : 1
    return 0
  })
  let balance = 0,
    totalTrades = 0,
    totalPayments = 0
  const out = lines.map(({ line }) => {
    balance += line.debit - line.credit
    totalTrades += line.debit
    totalPayments += line.credit
    return { ...line, balance }
  })
  return { lines: out, balance, totalTrades, totalPayments }
}

// Buy/sell volumes and average prices for one product, optionally within [from, to] (inclusive).
// Prices are kobo per kg; `last*` uses the latest trade in the range.
export function priceStats(rows, productId, from = '', to = '') {
  const s = { boughtQty: 0, soldQty: 0, purchaseValue: 0, salesValue: 0, lastBuy: 0, lastSell: 0 }
  // Newest first, so the first match of each type is the latest.
  for (const r of rows) {
    if (!trades(r) || r.product !== productId) continue
    if ((from && r.date < from) || (to && r.date > to)) continue
    if (r.type === 'Purchase') {
      if (!s.boughtQty) s.lastBuy = perKg(r.value, r.qty)
      s.boughtQty += r.qty
      s.purchaseValue += r.value
    } else {
      if (!s.soldQty) s.lastSell = perKg(r.value, r.qty)
      s.soldQty += r.qty
      s.salesValue += r.value
    }
  }
  const avgBuy = perKg(s.purchaseValue, s.boughtQty),
    avgSell = perKg(s.salesValue, s.soldQty)
  return { ...s, avgBuy, avgSell, margin: avgBuy && avgSell ? avgSell - avgBuy : 0 }
}

// Split one payment from/to a contact across their open trades, oldest first.
// Only trades dated on or before the payment date can receive it.
export function allocatePayment(rows, contactId, amount, date) {
  if (!Number.isSafeInteger(amount) || amount <= 0)
    throw new Error('Enter a payment amount greater than zero.')
  if (typeof date !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(date))
    throw new Error('Enter a valid payment date.')
  const open = chronological(rows).filter(
    (r) => trades(r) && r.contact === contactId && r.due > 0 && r.date <= date,
  )
  const available = open.reduce((a, r) => a + r.due, 0)
  if (!available)
    throw new Error(`Nothing is outstanding for this contact on or before ${displayDate(date)}.`)
  if (amount > available)
    throw new Error(
      `The amount exceeds the ${money(available)} outstanding on or before ${displayDate(date)}.`,
    )
  const allocation = []
  let left = amount
  for (const r of open) {
    const part = Math.min(left, r.due)
    allocation.push({ entry: r.id, amount: part })
    left -= part
    if (!left) break
  }
  return allocation
}

// Number of entries that use a product, contact or warehouse. Zero means it can be deleted.
// A destination (`to`) only counts on transfers, matching validate().
export function references(db, entityId) {
  return db.entries.filter(
    (t) =>
      t.product === entityId ||
      t.contact === entityId ||
      t.warehouse === entityId ||
      (t.type === 'Transfer' && t.to === entityId),
  ).length
}

// ---------------------------------------------------------------------------------------------
// Period reports. `from` / `to` are inclusive YYYY-MM-DD bounds; '' leaves that side open.
const inRange = (date, from, to) => (!from || date >= from) && (!to || date <= to)
const monthOf = (date) => date.slice(0, 7)
const monthLabel = (month) => displayDate(month + '-01', { month: 'short', year: 'numeric' })
// Calendar months from `first` to `last` (YYYY-MM), inclusive.
function months(first, last) {
  const out = []
  let [y, m] = first.split('-').map(Number)
  for (let month = first; month <= last; ) {
    out.push(month)
    if (++m > 12) (m = 1), y++
    month = String(y).padStart(4, '0') + '-' + String(m).padStart(2, '0')
  }
  return out
}
function totals() {
  return {
    sales: 0,
    purchases: 0,
    cogs: 0,
    transportOut: 0,
    gross: 0,
    losses: 0,
    expenses: 0,
    net: 0,
    soldQty: 0,
    boughtQty: 0,
    cashIn: 0,
    cashOut: 0,
  }
}
// Add everything dated inside the bucket chosen by `pickBucket(date)` (undefined = outside).
// Trade figures count by trade date; cash counts by payment date. Transport (`fee`) on a trade is
// paid by the business, so it is cash out on the trade date as well as part of cost or profit.
function accumulate(rows, expenses, pickBucket) {
  for (const r of rows) {
    const t = pickBucket(r.date)
    if (t) {
      if (r.type === 'Sale') {
        t.sales += r.value
        t.cogs += r.cost
        t.transportOut += r.fee
        t.gross += r.profit
        t.soldQty += r.qty
      } else if (r.type === 'Purchase') {
        t.purchases += r.value
        t.boughtQty += r.qty
      } else if (r.type === 'Loss') t.losses += r.cost
      if (trades(r)) t.cashOut += r.fee
    }
    if (trades(r))
      for (const p of r.payments) {
        const c = pickBucket(p.date)
        if (c) r.type === 'Sale' ? (c.cashIn += p.amount) : (c.cashOut += p.amount)
      }
  }
  for (const x of expenses) {
    const t = pickBucket(x.date)
    if (t) {
      t.expenses += x.amount
      t.cashOut += x.amount
    }
  }
}
const finish = (t) => ((t.net = t.gross - t.losses - t.expenses), t)

// One item per calendar month that overlaps [from, to]; each covers its whole month. An empty
// `from` starts at the earliest record (all time); an empty `to` means today.
export function monthly(rows, expenses = [], from = today(), to = today()) {
  to ||= today()
  if (!from) from = [rows.at(-1)?.date, ...expenses.map((x) => x.date)].reduce((m, d) => (d && d < m ? d : m), to)
  if (from > to) [from, to] = [to, from]
  const list = months(monthOf(from), monthOf(to)).map((month) => ({
    month,
    label: monthLabel(month),
    ...totals(),
  }))
  const byMonth = new Map(list.map((m) => [m.month, m]))
  accumulate(rows, expenses, (date) => byMonth.get(monthOf(date)))
  return list.map(finish)
}

// Totals for [from, to] (exact dates), with expenses by category, largest first.
export function profitAndLoss(rows, expenses = [], from = '', to = '') {
  const t = totals()
  accumulate(rows, expenses, (date) => (inRange(date, from, to) ? t : undefined))
  const byCategory = new Map()
  for (const x of expenses)
    if (inRange(x.date, from, to))
      byCategory.set(x.category, (byCategory.get(x.category) || 0) + x.amount)
  return {
    ...finish(t),
    byCategory: [...byCategory]
      .map(([category, amount]) => ({ category, amount }))
      .sort((a, b) => b.amount - a.amount || a.category.localeCompare(b.category)),
  }
}

// Ranking of buyers (sales) or suppliers (purchases) by trade value in [from, to].
// `paid` / `due` are as of now for the trades in the range. `daysToPay` averages, over trades in
// the range that are fully paid, the days from the trade to its last payment.
export function league(rows, role, from = '', to = '') {
  const type = role === 'Supplier' ? 'Purchase' : 'Sale'
  const byContact = new Map()
  let all = 0
  for (const r of rows) {
    if (r.type !== type || !inRange(r.date, from, to)) continue
    let c = byContact.get(r.contact)
    if (!c) {
      c = {
        contact: r.person || { id: r.contact, name: 'Unknown' },
        trades: 0,
        qty: 0,
        value: 0,
        profit: 0,
        paid: 0,
        due: 0,
        avgPrice: 0,
        share: 0,
        daysToPay: null,
        lastDate: r.date,
        settled: 0,
        days: 0,
      }
      byContact.set(r.contact, c)
    }
    c.trades++
    c.qty += r.qty
    c.value += r.value
    if (type === 'Sale') c.profit += r.profit
    c.paid += r.paid
    c.due += r.due
    if (r.date > c.lastDate) c.lastDate = r.date
    if (r.due === 0 && r.payments.length) {
      const last = r.payments.reduce((m, p) => (p.date > m ? p.date : m), r.date)
      c.settled++
      c.days += elapsed(r.date, last)
    }
    all += r.value
  }
  return [...byContact.values()]
    .map(({ settled, days, ...c }) => ({
      ...c,
      avgPrice: perKg(c.value, c.qty),
      share: all ? c.value / all : 0,
      daysToPay: settled ? Math.round((days / settled) * 10) / 10 : null,
    }))
    .sort((a, b) => b.value - a.value || (a.contact.name || '').localeCompare(b.contact.name || ''))
}

// Per product: stock on hand now, its value at the latest selling price, recent sales pace,
// days of cover and the age of the oldest batch. `stock` is calculate(db).stock.
export function stockHealth(rows, stock, asOf = today()) {
  const since = day(asOf, -30)
  const lastSell = new Map(),
    sold30 = new Map()
  // Newest first, so the first sale seen for a product is its latest.
  for (const r of rows) {
    if (r.type !== 'Sale' || r.date > asOf) continue
    if (!lastSell.has(r.product)) lastSell.set(r.product, perKg(r.value, r.qty))
    if (r.date > since) sold30.set(r.product, (sold30.get(r.product) || 0) + r.qty)
  }
  return stock.map((p) => {
    const price = lastSell.get(p.id) || 0,
      sold = sold30.get(p.id) || 0
    const oldestDate = p.batches.reduce(
      (m, l) => (!m || l.source.date < m ? l.source.date : m),
      '',
    )
    const daysCover = sold ? Math.floor((p.qty * 30) / sold) : null
    return {
      product: p,
      qty: p.qty,
      cost: p.cost,
      lastSell: price,
      marketValue: price ? Number((BigInt(p.qty) * BigInt(price) + 500n) / 1000n) : 0,
      sold30: sold,
      daysCover,
      oldestDate,
      oldestAge: oldestDate ? Math.max(0, elapsed(oldestDate, asOf)) : 0,
      reorder: p.qty <= p.threshold || (daysCover !== null && daysCover < 14),
    }
  })
}

// Per product quantities over [from, to]: opening stock, bought, sold, lost and closing stock,
// across all warehouses (transfers cancel out).
export function stockMovement(rows, products, from = '', to = '') {
  const m = new Map(
    products.map((p) => [p.id, { product: p, opening: 0, bought: 0, sold: 0, lost: 0, closing: 0 }]),
  )
  for (const r of rows) {
    const s = m.get(r.product)
    if (!s || r.type === 'Transfer' || (to && r.date > to)) continue
    const sign = r.type === 'Purchase' ? 1 : -1
    if (from && r.date < from) s.opening += sign * r.qty
    else if (r.type === 'Purchase') s.bought += r.qty
    else if (r.type === 'Sale') s.sold += r.qty
    else s.lost += r.qty
  }
  return [...m.values()].map((s) => ({ ...s, closing: s.opening + s.bought - s.sold - s.lost }))
}

// Average buying and selling price per kg for each of the last `count` calendar months up to the
// month of `asOf` (oldest first). 0 where there was no trade.
export function priceTrend(rows, productId, count = 12, asOf = today()) {
  const last = monthOf(asOf)
  const d = new Date(last + '-01T00:00Z')
  d.setUTCMonth(d.getUTCMonth() - Math.max(1, count) + 1)
  const list = months(d.toISOString().slice(0, 7), last).map((month) => ({
    month,
    label: monthLabel(month),
    bought: 0,
    sold: 0,
    boughtQty: 0,
    soldQty: 0,
  }))
  const byMonth = new Map(list.map((x) => [x.month, x]))
  for (const r of rows) {
    if (!trades(r) || r.product !== productId || r.date > asOf) continue
    const x = byMonth.get(monthOf(r.date))
    if (!x) continue
    if (r.type === 'Purchase') (x.bought += r.value), (x.boughtQty += r.qty)
    else (x.sold += r.value), (x.soldQty += r.qty)
  }
  return list.map(({ bought, sold, ...x }) => ({
    ...x,
    avgBuy: perKg(bought, x.boughtQty),
    avgSell: perKg(sold, x.soldQty),
  }))
}

// Trades past their due date with money still owed (row.overdue), oldest due date first.
export function overdue(rows) {
  const side = () => ({ total: 0, rows: [] })
  const result = { receivable: side(), payable: side() }
  for (const r of chronological(rows)) {
    if (!r.overdue) continue
    const s = r.type === 'Sale' ? result.receivable : result.payable
    s.total += r.due
    s.rows.push(r)
  }
  for (const s of [result.receivable, result.payable])
    s.rows.sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0))
  return result
}

// What happened in [from, to] (default one day): transactions dated then (oldest first), payments
// made or received then (on trades of any date), expenses, quantities and cash. newReceivable /
// newPayable are the parts of that period's sales / purchases still unpaid at the end of the period.
export function daybook(rows, expenses = [], from = today(), to = from) {
  const entries = [],
    payments = []
  let boughtQty = 0,
    soldQty = 0,
    cashIn = 0,
    cashOut = 0,
    newReceivable = 0,
    newPayable = 0
  for (const r of chronological(rows)) {
    const inside = inRange(r.date, from, to)
    if (inside) {
      entries.push(r)
      if (r.type === 'Purchase') boughtQty += r.qty
      if (r.type === 'Sale') soldQty += r.qty
      if (trades(r)) cashOut += r.fee
    }
    if (!trades(r)) continue
    let paidBy = 0
    for (const p of r.payments) {
      if (p.date <= to) paidBy += p.amount
      if (!inRange(p.date, from, to)) continue
      const direction = r.type === 'Sale' ? 'in' : 'out'
      payments.push({ date: p.date, amount: p.amount, row: r, direction })
      direction === 'in' ? (cashIn += p.amount) : (cashOut += p.amount)
    }
    if (inside) {
      if (r.type === 'Sale') newReceivable += r.value - paidBy
      else newPayable += r.value - paidBy
    }
  }
  payments.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  const spent = expenses
    .filter((x) => inRange(x.date, from, to))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  cashOut += sum(spent, (x) => x.amount)
  return { entries, payments, expenses: spent, boughtQty, soldQty, cashIn, cashOut, newReceivable, newPayable }
}

// What one contact owes us (buyer) or we owe them (supplier) right now.
export function balanceOf(rows, contactId) {
  let total = 0
  for (const r of rows) if (trades(r) && r.contact === contactId) total += r.due
  return total
}
