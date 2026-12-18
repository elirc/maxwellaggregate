import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blank, validate, id, today, day, sum } from '../src/ledger.js'
import { aging, statement, priceStats, allocatePayment, references, perKg } from '../src/insights.js'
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
