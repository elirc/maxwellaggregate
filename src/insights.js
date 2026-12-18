// Pure, browser-safe analytics over calculate(db).rows. Amounts are kobo, quantities grams,
// dates YYYY-MM-DD. Rows arrive newest first; position in that list encodes processing order
// (date, then entry order), so "oldest first" is simply the reversed list.
import { today, money, displayDate, num } from './ledger.js'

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
