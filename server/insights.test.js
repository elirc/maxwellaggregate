import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blank, validate, id, today, day, sum } from '../src/ledger.js'
import { aging, statement, priceStats, allocatePayment, references, perKg } from '../src/insights.js'
import { monthly, profitAndLoss, league, stockHealth, stockMovement, priceTrend } from '../src/insights.js'
import { overdue, daybook, balanceOf } from '../src/insights.js'
import { demo } from './demo.js'

const asOf = '2026-06-30'
function setup() {
  const db = blank()
  db.warehouses = [
    { id: 'w1', name: 'Main', address: '' },
    { id: 'w2', name: 'Depot', address: '' },
    { id: 'w3', name: 'Unused', address: '' },
  ]
  db.products = [
    { id: 'maize', name: 'Maize', threshold: 0 },
    { id: 'rice', name: 'Rice', threshold: 0 },
  ]
  db.contacts = [
    { id: 'sup', name: 'Supplier', role: 'Supplier', phone: '', address: '' },
    { id: 'sup2', name: 'Big supplier', role: 'Supplier', phone: '', address: '' },
    { id: 'buy', name: 'Buyer', role: 'Buyer', phone: '', address: '' },
    { id: 'idle', name: 'Idle', role: 'Buyer', phone: '', address: '' },
  ]
  function record(type, date, kg, rate, other = {}) {
    const contact = type === 'Purchase' ? 'sup' : type === 'Sale' ? 'buy' : ''
    const t = {
      id: id(),
      type,
      date,
      contact,
      product: 'maize',
      warehouse: 'w1',
      to: '',
      unit: 'kg',
      units: kg * 1000,
      rate: contact ? rate : 0,
      fee: 0,
      payments: [],
      note: '',
      ...other,
    }
    db.entries.push(t)
    return t
  }
  const pay = (t, amount, date = t.date) => t.payments.push({ id: id(), amount, date })
  return { db, record, pay }
}

test('aging buckets dues by days since the trade, per side and per contact', () => {
  const { db, record, pay } = setup()
  record('Purchase', '2026-01-01', 1000, 10000) // ₦100,000, 180 days → 90+
  const p2 = record('Purchase', '2026-05-15', 10, 10000, { contact: 'sup2' }) // 46 days
  pay(p2, 40000)
  record('Purchase', '2026-03-31', 10, 10000, { contact: 'sup2' }) // exactly 91 days → 90+
  const s1 = record('Sale', '2026-06-30', 10, 20000) // 0 days
  record('Sale', '2026-05-31', 10, 20000) // exactly 30 days → 0-30
  record('Sale', '2026-05-01', 10, 20000) // 60 days → 31-60
  record('Sale', '2026-04-01', 10, 20000) // 90 days → 61-90
  const settled = record('Sale', '2026-04-02', 10, 20000)
  pay(settled, 200000)
  record('Transfer', '2026-02-01', 5, 0, { to: 'w2' })
  pay(s1, 50000)
  const { rows } = validate(db)
  const { receivable, payable } = aging(rows, asOf)
  assert.deepEqual(receivable.buckets, [150000 + 200000, 200000, 200000, 0])
  assert.equal(receivable.total, 750000)
  assert.equal(receivable.contacts.length, 1)
  assert.equal(receivable.contacts[0].contact.name, 'Buyer')
  assert.equal(receivable.contacts[0].oldest, '2026-04-01')
  assert.deepEqual(receivable.contacts[0].buckets, receivable.buckets)
  assert.deepEqual(payable.buckets, [0, 60000, 0, 10000000 + 100000])
  assert.equal(payable.total, 10160000)
  // Sorted by total, largest first.
  assert.deepEqual(
    payable.contacts.map((c) => [c.contact.id, c.total, c.oldest]),
    [
      ['sup', 10000000, '2026-01-01'],
      ['sup2', 160000, '2026-03-31'],
    ],
  )
  // Trades after the as-of date are not yet outstanding.
  assert.equal(aging(rows, '2026-05-01').receivable.total, 400000)
  assert.deepEqual(aging([], asOf).payable, { total: 0, buckets: [0, 0, 0, 0], contacts: [] })
})

test('aging defaults to today', () => {
  const { db, record } = setup()
  record('Sale', day(today(), -45), 10, 100, { contact: 'buy' })
  record('Purchase', day(today(), -60), 20, 100)
  db.entries.reverse()
  const { receivable } = aging(validate(db).rows)
  assert.deepEqual(receivable.buckets, [0, 1000, 0, 0])
})

test('statement interleaves trades and payments with a running balance', () => {
  const { db, record, pay } = setup()
  const a = record('Purchase', '2026-03-01', 10, 10000) // 100,000
  const b = record('Purchase', '2026-03-05', 5, 10000) // 50,000
  pay(a, 30000, '2026-03-05')
  pay(a, 70000, '2026-03-10')
  pay(b, 20000, '2026-03-05')
  record('Purchase', '2026-03-02', 1, 10000, { contact: 'sup2' })
  record('Sale', '2026-03-06', 2, 10000)
  const { rows } = validate(db)
  const s = statement(rows, 'sup')
  const ref = (t) => 'TX-' + t.id.slice(0, 8).toUpperCase()
  assert.deepEqual(
    s.lines.map((l) => [l.date, l.kind, l.ref, l.debit, l.credit, l.balance]),
    [
      ['2026-03-01', 'Trade', ref(a), 100000, 0, 100000],
      // Same date: entry order, a (entered first) before b; a trade precedes its own payments.
      ['2026-03-05', 'Payment', ref(a), 0, 30000, 70000],
      ['2026-03-05', 'Trade', ref(b), 50000, 0, 120000],
      ['2026-03-05', 'Payment', ref(b), 0, 20000, 100000],
      ['2026-03-10', 'Payment', ref(a), 0, 70000, 30000],
    ],
  )
  assert.equal(s.balance, 30000)
  assert.equal(s.totalTrades, 150000)
  assert.equal(s.totalPayments, 120000)
  assert.equal(s.balance, sum(rows.filter((r) => r.contact === 'sup'), (r) => r.due))
  assert.match(s.lines[0].description, /Purchase · Maize · 10 kg/)
  assert.match(s.lines[1].description, /Payment made/)
  const buyer = statement(rows, 'buy')
  assert.equal(buyer.lines.length, 1)
  assert.deepEqual(statement(rows, 'idle'), {
    lines: [],
    balance: 0,
    totalTrades: 0,
    totalPayments: 0,
  })
})

test('priceStats averages per kg, honours the date range and reports the latest prices', () => {
  const { db, record } = setup()
  record('Purchase', '2026-01-10', 100, 30000) // ₦300/kg
  record('Purchase', '2026-02-10', 300, 40000, { fee: 99999 }) // ₦400/kg, fee ignored
  record('Purchase', '2026-02-10', 1, 1, { product: 'rice' })
  record('Sale', '2026-02-20', 200, 50000)
  record('Sale', '2026-03-01', 10, 55500, { unit: 't', units: 10 }) // 10 kg at ₦555/t → 55.5 kobo/kg
  const { rows } = validate(db)
  const all = priceStats(rows, 'maize')
  assert.equal(all.boughtQty, 400000)
  assert.equal(all.soldQty, 210000)
  assert.equal(all.purchaseValue, 15000000)
  assert.equal(all.salesValue, 10000000 + 555)
  assert.equal(all.avgBuy, 37500)
  assert.equal(all.avgSell, Math.round((10000555 * 1000) / 210000))
  assert.equal(all.margin, all.avgSell - all.avgBuy)
  assert.equal(all.lastBuy, 40000)
  assert.equal(all.lastSell, 56) // 55.5 rounds half up
  const feb = priceStats(rows, 'maize', '2026-02-01', '2026-02-28')
  assert.deepEqual(
    [feb.boughtQty, feb.soldQty, feb.avgBuy, feb.avgSell, feb.lastBuy, feb.lastSell, feb.margin],
    [300000, 200000, 40000, 50000, 40000, 50000, 10000],
  )
  const jan = priceStats(rows, 'maize', '', '2026-01-31')
  assert.deepEqual([jan.avgBuy, jan.avgSell, jan.margin, jan.lastSell], [30000, 0, 0, 0])
  const none = priceStats(rows, 'nothing')
  assert.ok(Object.values(none).every((v) => v === 0))
  assert.equal(perKg(1, 3000), 0)
  assert.equal(perKg(3, 2000), 2) // 1.5 rounds half up
  assert.equal(perKg(1e14, 1), 1e17)
})

test('allocatePayment settles the oldest open trades first, up to the payment date', () => {
  const { db, record, pay } = setup()
  const a = record('Sale', '2026-03-01', 10, 10000) // 100,000
  const b = record('Sale', '2026-02-01', 10, 10000) // older, entered later
  const c = record('Sale', '2026-03-01', 5, 10000) // 50,000, same date as a, entered after
  const later = record('Sale', '2026-04-01', 5, 10000)
  pay(b, 60000)
  record('Purchase', '2026-01-01', 100, 100)
  db.entries.unshift(db.entries.pop()) // stock purchase first
  const { rows } = validate(db)
  assert.deepEqual(allocatePayment(rows, 'buy', 120000, '2026-03-15'), [
    { entry: b.id, amount: 40000 },
    { entry: a.id, amount: 80000 },
  ])
  assert.deepEqual(allocatePayment(rows, 'buy', 190000, '2026-03-01'), [
    { entry: b.id, amount: 40000 },
    { entry: a.id, amount: 100000 },
    { entry: c.id, amount: 50000 },
  ])
  assert.throws(() => allocatePayment(rows, 'buy', 190001, '2026-03-01'), /exceeds the ₦1,900/)
  assert.equal(allocatePayment(rows, 'buy', 240000, '2026-04-01').at(-1).entry, later.id)
  assert.throws(() => allocatePayment(rows, 'buy', 0, '2026-04-01'), /greater than zero/)
  assert.throws(() => allocatePayment(rows, 'buy', -5, '2026-04-01'), /greater than zero/)
  assert.throws(() => allocatePayment(rows, 'buy', 1.5, '2026-04-01'), /greater than zero/)
  assert.throws(() => allocatePayment(rows, 'buy', 1, ''), /valid payment date/)
  assert.throws(() => allocatePayment(rows, 'buy', 1, '2026-01-15'), /Nothing is outstanding/)
  assert.throws(() => allocatePayment(rows, 'idle', 1, '2026-04-01'), /Nothing is outstanding/)
  // Applying the allocation produces a ledger that still validates.
  const plan = allocatePayment(rows, 'buy', 190000, '2026-03-20')
  for (const { entry, amount } of plan)
    db.entries.find((t) => t.id === entry).payments.push({ id: id(), amount, date: '2026-03-20' })
  const after = validate(db).rows
  assert.deepEqual(
    [b, a, c, later].map((t) => after.find((r) => r.id === t.id).due),
    [0, 0, 0, 50000],
  )
})

test('references counts entries using an entity, so unused ones can be deleted', () => {
  const { db, record } = setup()
  record('Purchase', '2026-01-01', 10, 100)
  record('Transfer', '2026-01-02', 5, 0, { to: 'w2' })
  record('Sale', '2026-01-03', 1, 100, { warehouse: 'w2', to: 'w3' }) // stale `to` is ignored
  assert.equal(references(db, 'maize'), 3)
  assert.equal(references(db, 'w1'), 2)
  assert.equal(references(db, 'w2'), 2)
  assert.equal(references(db, 'w3'), 0)
  assert.equal(references(db, 'sup'), 1)
  assert.equal(references(db, 'idle'), 0)
  assert.equal(references(db, 'rice'), 0)
  validate(db)
  db.contacts = db.contacts.filter((c) => c.id !== 'idle')
  db.products = db.products.filter((p) => p.id !== 'rice')
  db.warehouses = db.warehouses.filter((w) => w.id !== 'w3')
  validate(db)
})

test('insights on the demo ledger are internally consistent', () => {
  const db = demo()
  const { rows } = validate(db)
  const { receivable, payable } = aging(rows)
  const due = (type) => sum(rows.filter((r) => r.type === type), (r) => r.due)
  assert.equal(receivable.total, due('Sale'))
  assert.equal(payable.total, due('Purchase'))
  assert.equal(sum(receivable.buckets, (b) => b), receivable.total)
  // The demo keeps balances of several ages so every report has content.
  assert.ok(receivable.buckets.filter(Boolean).length >= 3, String(receivable.buckets))
  assert.ok(payable.buckets.filter(Boolean).length >= 2, String(payable.buckets))
  for (const c of db.contacts) {
    const s = statement(rows, c.id)
    assert.equal(s.balance, sum(rows.filter((r) => r.contact === c.id), (r) => r.due))
    assert.equal(s.totalTrades - s.totalPayments, s.balance)
  }
  for (const p of db.products) {
    const stats = priceStats(rows, p.id)
    assert.ok(stats.avgSell > stats.avgBuy && stats.margin > 0)
    assert.ok(references(db, p.id) > 0)
  }
  assert.ok(rows.some((r) => r.type === 'Transfer') && rows.some((r) => r.type === 'Loss'))
  assert.ok(db.contacts.some((c) => c.phone))
})

// A small season, worked out by hand (kobo, grams):
// P1 1 Jan+9: 100 kg maize @ ₦100 + ₦50 transport, paid on the day          lot 1: 100 kg, 1,005,000
// P2 5 Feb:   50 kg @ ₦120 from sup2, due 19 Feb, ₦2,000 paid 20 Feb         lot 2:  50 kg,   600,000
// S1 10 Feb:  60 kg @ ₦150 to buy, ₦30 transport, paid 25 Feb    cost 603,000 profit 294,000
// S2 28 Feb:  50 kg @ ₦160 to buy2, due 10 Mar, unpaid           cost 402,000 + 120,000, profit 278,000
// L1 5 Mar:   5 kg lost (from lot 2)                                cost 60,000
// T1 6 Mar:   10 kg to w2 (from lot 2, cost 120,000)
// S3 15 Mar:  10 kg @ ₦170 at w2 to buy, paid on the day          cost 120,000 profit 50,000
// Expenses: rent ₦500 1 Feb, wages ₦300 15 Feb, rent ₦500 1 Mar, other ₦50 20 Mar.
function season() {
  const { db, record, pay } = setup()
  db.contacts.push({ id: 'buy2', name: 'Second buyer', role: 'Buyer', phone: '', address: '' })
  const p1 = record('Purchase', '2026-01-10', 100, 10000, { fee: 5000 })
  pay(p1, 1000000)
  const p2 = record('Purchase', '2026-02-05', 50, 12000, { contact: 'sup2', dueDate: '2026-02-19' })
  pay(p2, 200000, '2026-02-20')
  const s1 = record('Sale', '2026-02-10', 60, 15000, { fee: 3000 })
  pay(s1, 900000, '2026-02-25')
  const s2 = record('Sale', '2026-02-28', 50, 16000, { contact: 'buy2', dueDate: '2026-03-10' })
  const l1 = record('Loss', '2026-03-05', 5, 0)
  record('Transfer', '2026-03-06', 10, 0, { to: 'w2' })
  const s3 = record('Sale', '2026-03-15', 10, 17000, { warehouse: 'w2' })
  pay(s3, 170000)
  db.expenses = [
    { id: 'x1', date: '2026-02-01', category: 'Rent and storage', amount: 50000, note: '' },
    { id: 'x2', date: '2026-02-15', category: 'Wages', amount: 30000, note: '' },
    { id: 'x3', date: '2026-03-01', category: 'Rent and storage', amount: 50000, note: '' },
    { id: 'x4', date: '2026-03-20', category: 'Other', amount: 5000, note: '' },
  ]
  const result = validate(db)
  return { db, ...result, p1, p2, s1, s2, s3, l1 }
}
const zero = { sales: 0, purchases: 0, cogs: 0, transportOut: 0, gross: 0, losses: 0, expenses: 0, net: 0, soldQty: 0, boughtQty: 0, cashIn: 0, cashOut: 0 }

test('season: FIFO figures behind the hand-worked expectations', () => {
  const { rows, stock, s1, s2, s3, l1 } = season()
  const by = (t) => rows.find((r) => r.id === t.id)
  assert.deepEqual([by(s1).cost, by(s1).profit], [603000, 294000])
  assert.deepEqual([by(s2).cost, by(s2).profit], [522000, 278000])
  assert.deepEqual([by(s3).cost, by(s3).profit, by(l1).cost], [120000, 50000, 60000])
  assert.deepEqual([stock[0].qty, stock[0].cost], [25000, 300000])
})

test('monthly gives whole calendar months with trade, cost, expense and cash figures', () => {
  const { rows, expenses } = season()
  const months = monthly(rows, expenses, '2026-01-15', '2026-03-31')
  assert.deepEqual(months.map((m) => [m.month, m.label]), [
    ['2026-01', 'Jan 2026'],
    ['2026-02', 'Feb 2026'],
    ['2026-03', 'Mar 2026'],
  ])
  const strip = ({ month, label, ...rest }) => rest
  // Transport on a trade is paid in cash on the trade date.
  assert.deepEqual(strip(months[0]), { ...zero, purchases: 1000000, boughtQty: 100000, cashOut: 1005000 })
  assert.deepEqual(strip(months[1]), {
    sales: 1700000,
    purchases: 600000,
    cogs: 1125000,
    transportOut: 3000,
    gross: 572000,
    losses: 0,
    expenses: 80000,
    net: 492000,
    soldQty: 110000,
    boughtQty: 50000,
    cashIn: 900000,
    cashOut: 200000 + 3000 + 80000,
  })
  assert.deepEqual(strip(months[2]), {
    ...zero,
    sales: 170000,
    cogs: 120000,
    gross: 50000,
    losses: 60000,
    expenses: 55000,
    net: -65000,
    soldQty: 10000,
    cashIn: 170000,
    cashOut: 55000,
  })
  // Bounds in either order, across a year end, and with no data.
  assert.deepEqual(monthly(rows, expenses, '2026-03-31', '2026-01-15').map((m) => m.month), ['2026-01', '2026-02', '2026-03'])
  assert.deepEqual(monthly([], [], '2025-11-20', '2026-02-02').map((m) => m.month), ['2025-11', '2025-12', '2026-01', '2026-02'])
  assert.deepEqual(strip(monthly([], [], '2025-11-20', '2025-11-20')[0]), zero)
  // All time: from the first record (rows are newest first; expenses may start earlier).
  assert.deepEqual(monthly(rows, expenses, '', '2026-03-31').map((m) => m.month), ['2026-01', '2026-02', '2026-03'])
  const early = [{ id: 'x0', date: '2025-12-30', category: 'Other', amount: 1, note: '' }, ...expenses]
  assert.equal(monthly(rows, early, '', '2026-03-31')[0].month, '2025-12')
  assert.equal(monthly([], [], '', '').length, 1)
})

test('profitAndLoss totals exact dates and ranks expense categories', () => {
  const { rows, expenses } = season()
  const pl = profitAndLoss(rows, expenses, '2026-02-10', '2026-03-05')
  assert.deepEqual(pl, {
    sales: 1700000,
    purchases: 0,
    cogs: 1125000,
    transportOut: 3000,
    gross: 572000,
    losses: 60000,
    expenses: 80000,
    net: 432000,
    soldQty: 110000,
    boughtQty: 0,
    cashIn: 900000,
    cashOut: 283000,
    byCategory: [
      { category: 'Rent and storage', amount: 50000 },
      { category: 'Wages', amount: 30000 },
    ],
  })
  const all = profitAndLoss(rows, expenses)
  assert.equal(all.net, 492000 - 65000)
  assert.equal(all.gross, all.sales - all.cogs - all.transportOut)
  assert.deepEqual(all.byCategory.map((c) => c.category), ['Rent and storage', 'Wages', 'Other'])
  assert.deepEqual(profitAndLoss([], []), { ...zero, byCategory: [] })
})

test('league ranks contacts by value with profit, payment speed and share', () => {
  const { rows } = season()
  const buyers = league(rows, 'Buyer')
  assert.deepEqual(
    buyers.map((c) => [c.contact.id, c.trades, c.qty, c.value, c.profit, c.paid, c.due, c.avgPrice, c.daysToPay, c.lastDate]),
    [
      ['buy', 2, 70000, 1070000, 344000, 1070000, 0, 15286, 7.5, '2026-03-15'],
      ['buy2', 1, 50000, 800000, 278000, 0, 800000, 16000, null, '2026-02-28'],
    ],
  )
  assert.equal(buyers[0].share, 1070000 / 1870000)
  assert.equal(buyers[0].share + buyers[1].share, 1)
  const suppliers = league(rows, 'Supplier')
  assert.deepEqual(
    suppliers.map((c) => [c.contact.id, c.value, c.profit, c.paid, c.due, c.daysToPay]),
    [
      ['sup', 1000000, 0, 1000000, 0, 0],
      ['sup2', 600000, 0, 200000, 400000, null],
    ],
  )
  // A range keeps only trades dated in it.
  assert.deepEqual(league(rows, 'Buyer', '2026-03-01', '2026-03-31').map((c) => [c.contact.id, c.value, c.share]), [['buy', 170000, 1]])
  assert.deepEqual(league([], 'Buyer'), [])
})

test('stockHealth values stock at the latest selling price and flags short cover', () => {
  const { rows, stock } = season()
  const [maize, rice] = stockHealth(rows, stock, '2026-03-20')
  assert.equal(maize.product.id, 'maize')
  assert.deepEqual(
    [maize.qty, maize.cost, maize.lastSell, maize.marketValue, maize.sold30, maize.daysCover, maize.oldestDate, maize.oldestAge, maize.reorder],
    // 25 kg at ₦170; 60 kg sold since 18 Feb → 12 days of cover; oldest batch from 5 Feb, 43 days.
    [25000, 300000, 17000, 425000, 60000, 12, '2026-02-05', 43, true],
  )
  assert.deepEqual(
    [rice.qty, rice.lastSell, rice.marketValue, rice.sold30, rice.daysCover, rice.oldestDate, rice.oldestAge, rice.reorder],
    [0, 0, 0, 0, null, '', 0, true],
  )
  // Later, nothing sold in the last 30 days: no cover figure, and above the threshold.
  const later = stockHealth(rows, stock, '2026-06-01')[0]
  assert.deepEqual([later.sold30, later.daysCover, later.reorder, later.oldestAge], [0, null, false, 116])
  // Sales after asOf are ignored.
  assert.equal(stockHealth(rows, stock, '2026-03-01')[0].lastSell, 16000)
})

test('stockMovement reconciles opening, bought, sold, lost and closing; transfers cancel out', () => {
  const { rows, stock, db } = season()
  const feb = stockMovement(rows, db.products, '2026-02-01', '2026-02-28')
  assert.deepEqual(feb.map(({ product, ...m }) => [product.id, m]), [
    ['maize', { opening: 100000, bought: 50000, sold: 110000, lost: 0, closing: 40000 }],
    ['rice', { opening: 0, bought: 0, sold: 0, lost: 0, closing: 0 }],
  ])
  const after = stockMovement(rows, db.products, '2026-03-01', '')[0]
  assert.deepEqual([after.opening, after.bought, after.sold, after.lost, after.closing], [40000, 0, 10000, 5000, 25000])
  assert.equal(after.closing, stock[0].qty)
  assert.equal(stockMovement(rows, db.products)[0].closing, stock[0].qty)
})

test('priceTrend lists the last months with average prices per kg', () => {
  const { rows } = season()
  const trend = priceTrend(rows, 'maize', 3, '2026-03-20')
  assert.deepEqual(
    trend.map((m) => [m.month, m.label, m.avgBuy, m.avgSell, m.boughtQty, m.soldQty]),
    [
      ['2026-01', 'Jan 2026', 10000, 0, 100000, 0],
      ['2026-02', 'Feb 2026', 12000, 15455, 50000, 110000], // ₦17,000 for 110 kg
      ['2026-03', 'Mar 2026', 0, 17000, 0, 10000],
    ],
  )
  assert.equal(priceTrend(rows, 'maize', 12, '2026-03-20').length, 12)
  assert.equal(priceTrend(rows, 'maize', 12, '2026-03-20')[0].month, '2025-04')
  assert.deepEqual(priceTrend(rows, 'maize', 2, '2026-01-31').map((m) => m.month), ['2025-12', '2026-01'])
  assert.ok(priceTrend(rows, 'rice', 3, '2026-03-20').every((m) => m.avgBuy === 0 && m.avgSell === 0))
})

test('overdue lists unpaid trades past their due date, oldest due date first', () => {
  const { db, record, pay } = setup()
  record('Purchase', '2026-01-01', 100, 10000, { dueDate: '2026-01-31' }) // ₦10,000 owed
  const part = record('Sale', '2026-02-01', 10, 20000, { dueDate: '2026-02-15' })
  pay(part, 50000)
  record('Sale', '2026-01-20', 10, 20000, { dueDate: '2026-02-01' })
  const paid = record('Sale', '2026-01-05', 10, 20000, { dueDate: '2026-01-10' })
  pay(paid, 200000)
  record('Sale', '2026-01-06', 10, 20000, { dueDate: '2099-12-31' })
  record('Sale', '2026-01-07', 10, 20000)
  const { rows } = validate(db)
  const o = overdue(rows)
  assert.equal(o.receivable.total, 150000 + 200000)
  assert.deepEqual(o.receivable.rows.map((r) => r.dueDate), ['2026-02-01', '2026-02-15'])
  assert.equal(o.payable.total, 1000000)
  assert.ok(o.receivable.rows.every((r) => r.overdue && r.daysOverdue > 0))
  assert.deepEqual(overdue([]), { receivable: { total: 0, rows: [] }, payable: { total: 0, rows: [] } })
})

test('daybook gathers one day or a range of entries, payments, expenses and cash', () => {
  const { rows, expenses, s1, s2, p2 } = season()
  const one = daybook(rows, expenses, '2026-02-28')
  assert.deepEqual(one.entries.map((r) => r.id), [s2.id])
  assert.deepEqual([one.payments, one.expenses], [[], []])
  assert.deepEqual([one.boughtQty, one.soldQty, one.cashIn, one.cashOut, one.newReceivable, one.newPayable], [0, 50000, 0, 0, 800000, 0])
  const feb = daybook(rows, expenses, '2026-02-01', '2026-02-28')
  assert.deepEqual(feb.entries.map((r) => r.id), [p2.id, s1.id, s2.id])
  assert.deepEqual(
    feb.payments.map((p) => [p.date, p.amount, p.row.id, p.direction]),
    [
      ['2026-02-20', 200000, p2.id, 'out'],
      ['2026-02-25', 900000, s1.id, 'in'],
    ],
  )
  assert.deepEqual(feb.expenses.map((x) => x.id), ['x1', 'x2'])
  assert.deepEqual(
    [feb.boughtQty, feb.soldQty, feb.cashIn, feb.cashOut, feb.newReceivable, feb.newPayable],
    [50000, 110000, 900000, 200000 + 3000 + 80000, 800000, 400000],
  )
  // A payment made after the period does not reduce what the period's trades left owing.
  const early = daybook(rows, expenses, '2026-02-10')
  assert.deepEqual([early.newReceivable, early.cashIn, early.cashOut], [900000, 0, 3000])
})

test('balanceOf is what a contact owes now', () => {
  const { rows } = season()
  assert.equal(balanceOf(rows, 'buy2'), 800000)
  assert.equal(balanceOf(rows, 'sup2'), 400000)
  assert.equal(balanceOf(rows, 'buy'), 0)
  assert.equal(balanceOf(rows, 'nobody'), 0)
  assert.equal(balanceOf(rows, 'buy2'), statement(rows, 'buy2').balance)
})

test('new insights on the demo ledger agree with each other', () => {
  const db = demo()
  const { rows, stock, expenses } = validate(db)
  const first = rows.at(-1).date
  const months = monthly(rows, expenses, first, today())
  const pl = profitAndLoss(rows, expenses, first.slice(0, 8) + '01', today())
  for (const key of ['sales', 'purchases', 'cogs', 'gross', 'losses', 'expenses', 'net', 'cashIn', 'cashOut'])
    assert.equal(sum(months, (m) => m[key]), pl[key], key)
  assert.equal(pl.gross, pl.sales - pl.cogs - pl.transportOut)
  assert.equal(sum(pl.byCategory, (c) => c.amount), pl.expenses)
  for (const role of ['Buyer', 'Supplier']) {
    const l = league(rows, role)
    assert.ok(Math.abs(sum(l, (c) => c.share) - 1) < 1e-9)
    for (const c of l) assert.equal(c.due, balanceOf(rows, c.contact.id))
  }
  const moves = stockMovement(rows, db.products)
  assert.deepEqual(moves.map((m) => m.closing), stock.map((p) => p.qty))
  const health = stockHealth(rows, stock)
  assert.ok(health.every((h) => h.marketValue >= 0 && (h.daysCover === null || h.daysCover >= 0)))
  assert.ok(health.some((h) => h.sold30 > 0))
  const o = overdue(rows)
  assert.equal(o.receivable.total, sum(rows.filter((r) => r.overdue && r.type === 'Sale'), (r) => r.due))
  const book = daybook(rows, expenses, first, today())
  assert.equal(book.entries.length, rows.length)
  assert.equal(book.expenses.length, expenses.length)
  assert.equal(book.cashIn, pl.cashIn)
  assert.equal(priceTrend(rows, db.products[0].id).length, 12)
})
