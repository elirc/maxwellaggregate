import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blank, validate, calculate, id, today, day, sum, grams, total } from '../src/ledger.js'
import { demo } from './demo.js'
function setup() {
  const db = blank()
  db.products = [{ name: 'Yam', id: 'yam', threshold: 0 }]
  db.contacts = ['Supplier', 'Buyer'].map((role) => ({
    name: role,
    id: role,
    role,
    phone: '',
    address: '',
  }))
  db.warehouses = ['a', 'b'].map((name) => ({ name, address: '', id: name }))
  function record(type, kg, other = {}) {
    const contact = type === 'Purchase' ? 'Supplier' : type === 'Sale' ? 'Buyer' : ''
    const r = {
      id: id(),
      type,
      date: today(),
      contact,
      product: 'yam',
      warehouse: 'a',
      unit: 'kg',
      units: kg * 1000,
      rate: contact ? 10000 : 0,
      fee: 0,
      payments: [],
      note: '',
      ...other,
    }
    db.entries.push(r)
    return r
  }
  return { db, record }
}
test('demo has separately traceable stock', () => {
  const { stock, rows } = validate(demo())
  assert.equal(
    sum(stock, (p) => p.qty),
    24850000,
  )
  assert.ok(rows.filter((r) => r.type === 'Sale').every((r) => sum(r.sources, (l) => l.qty) === r.qty))
})
test('FIFO preserves purchase costs through transfers, sales, shrinkage and mixed units', () => {
  const { db, record } = setup()
  const first = record('Purchase', 2, { unit: 'bags', bag: 50, rate: 100000, fee: 5000 })
  record('Purchase', 0.1, { unit: 't', rate: 2000000 })
  record('Transfer', 125, { to: 'b' })
  record('Sale', 120, { warehouse: 'b', rate: 4000, fee: 250 })
  record('Loss', 5, { warehouse: 'b' })
  const { rows, stock } = validate(db)
  assert.equal(rows[1].sources[0].source.id, first.id)
  assert.equal(rows[1].cost, 245000)
  assert.equal(rows[1].profit, 234750)
  assert.equal(stock[0].qty, 75000)
  assert.equal(stock[0].cost, 150000)
})
test('backdated or wrong-location sales cannot overdraw stock', () => {
  const { db, record } = setup()
  record('Purchase', 10)
  const sale = record('Sale', 10, { warehouse: 'b' })
  assert.throws(() => validate(db), /Insufficient/)
  sale.warehouse = 'a'
  sale.date = day(today(), -1)
  assert.throws(() => validate(db), /Insufficient/)
  sale.date = today()
  assert.equal(validate(db).stock[0].qty, 0)
  db.entries.shift()
  assert.throws(() => validate(db), /Insufficient/)
})
test('kobo rounding preserves total batch cost', () => {
  const { db, record } = setup()
  record('Purchase', 3, { rate: 111, fee: 1 })
  for (let i = 0; i < 3; i++) record('Sale', 1)
  assert.equal(
    sum(validate(db).rows, (r) => r.cost),
    334,
  )
})
test('payments and invalid weights are checked', () => {
  const { db, record } = setup()
  const r = record('Purchase', 10, { payments: [{ id: id(), date: today(), amount: 1000 }] })
  assert.equal(validate(db).rows[0].due, 99000)
  r.payments[0].amount = 100001
  assert.throws(() => validate(db))
  r.payments = []
  r.unit = 'bags'
  r.bag = 0
  assert.throws(() => validate(db))
})
test('validate rejects malformed shapes with a readable message, not a TypeError', () => {
  const good = setup().db
  for (const bad of [
    null,
    [],
    'ledger',
    { ...good, profile: null },
    { ...good, warehouses: undefined },
    { ...good, products: {} },
    { ...good, contacts: [null] },
    { ...good, entries: [1] },
  ])
    assert.throws(() => validate(bad), { constructor: Error, message: 'Invalid ledger format.' })
  const { db, record } = setup()
  record('Purchase', 1, { payments: [null] })
  assert.throws(() => validate(db), { constructor: Error, message: 'Invalid ledger format.' })
  db.entries[0].payments = []
  record('Loss', 1).payments = undefined
  assert.throws(() => validate(db), { constructor: Error, message: 'Invalid ledger format.' })
})
test('transfers back and forth keep the purchase cost and FIFO position', () => {
  const { db, record } = setup()
  const old = record('Purchase', 10, { date: day(today(), -5), rate: 10000 })
  const fresh = record('Purchase', 10, { date: day(today(), -1), rate: 20000 })
  record('Transfer', 4, { date: day(today(), -4), to: 'b' })
  record('Transfer', 4, { date: day(today(), -3), warehouse: 'b', to: 'a' })
  const sale = record('Sale', 8)
  const { rows } = validate(db)
  const row = rows.find((r) => r.id === sale.id)
  // The returned 4 kg keep the old purchase's place ahead of the newer purchase.
  assert.deepEqual(
    row.sources.map((s) => [s.source.id, s.qty]),
    [
      [old.id, 6000],
      [old.id, 2000],
    ],
  )
  assert.equal(row.cost, 80000)
  assert.equal(validate(db).stock[0].qty, 12000)
  assert.ok(fresh.id)
})
test('insufficient stock names the product, place and available quantity', () => {
  const { db, record } = setup()
  record('Purchase', 2.5)
  record('Loss', 3)
  assert.throws(() => validate(db), /Insufficient Yam at a on .* Available: 2\.5 kg\./)
})

// The pre-optimisation algorithm (filter + sort all lots per withdrawal), kept as the reference.
function legacyCalculate(db) {
  const lots = [],
    rows = [],
    catalog = new Map([...db.products, ...db.contacts, ...db.warehouses].map((e) => [e.id, e]))
  const entries = db.entries
    .map((t, i) => ({ ...t, sequence: i, ref: 'TX-' + t.id.slice(0, 8).toUpperCase() }))
    .sort((a, b) => a.date.localeCompare(b.date))
  for (const t of entries) {
    const qty = grams(t),
      value = total(t),
      paid = sum(t.payments, (p) => p.amount)
    const row = { ...t, qty, value, paid, due: value - paid, sources: [], cost: 0, profit: 0 }
    if (t.type === 'Purchase') {
      lots.push({ source: row, warehouse: t.warehouse, qty, cost: value + t.fee })
    } else {
      let left = qty
      const available = lots
        .filter((l) => l.qty && l.warehouse === t.warehouse && l.source.product === t.product)
        .sort(
          (a, b) => a.source.date.localeCompare(b.source.date) || a.source.sequence - b.source.sequence,
        )
      for (const l of available) {
        const used = Math.min(left, l.qty)
        const cost = Number(
          (BigInt(l.cost) * BigInt(used) + BigInt(Math.floor(l.qty / 2))) / BigInt(l.qty),
        )
        l.qty -= used
        l.cost -= cost
        left -= used
        row.sources.push({ source: l.source, qty: used, cost })
        row.cost += cost
        if (t.type === 'Transfer') lots.push({ source: l.source, warehouse: t.to, qty: used, cost })
        if (!left) break
      }
      if (left) throw new Error('Insufficient ' + row.ref)
      if (t.type === 'Sale') row.profit = value - row.cost - t.fee
    }
    rows.push(row)
  }
  const stock = db.products.map((p) => {
    const batches = lots.filter((l) => l.qty && l.source.product === p.id)
    return { ...p, batches, qty: sum(batches, (l) => l.qty), cost: sum(batches, (l) => l.cost) }
  })
  return { rows: rows.reverse(), stock, lots: lots.filter((l) => l.qty) }
}
function fingerprint(fn, db) {
  let result
  try {
    result = fn(db)
  } catch (error) {
    return 'throws ' + /TX-\w+/.exec(error.message)?.[0]
  }
  const lot = (l) => [l.source.id, l.warehouse, l.qty, l.cost]
  return JSON.stringify([
    result.rows.map((r) => [
      r.id,
      r.qty,
      r.value,
      r.due,
      r.cost,
      r.profit,
      r.sources.map((s) => [s.source.id, s.qty, s.cost]),
    ]),
    result.stock.map((p) => [p.id, p.qty, p.cost, p.batches.map(lot)]),
    result.lots.map(lot),
  ])
}
test('optimised FIFO matches the legacy algorithm on random ledgers', () => {
  let seed = 7
  const rand = () => {
    seed = (seed + 0x6d2b79f5) | 0
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
  const pick = (list) => list[Math.floor(rand() * list.length)]
  const int = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1))
  let accepted = 0,
    rejected = 0
  for (let run = 0; run < 15; run++) {
    const { db } = setup()
    db.products.push({ name: 'Rice', id: 'rice', threshold: 0 })
    db.warehouses.push({ name: 'c', address: '', id: 'c' })
    for (let step = 0; step < 70; step++) {
      const type = rand() < 0.4 ? 'Purchase' : pick(['Sale', 'Transfer', 'Loss'])
      const unit = pick(['kg', 'kg', 't', 'bags'])
      const warehouse = pick(['a', 'b', 'c'])
      const t = {
        id: id(),
        type,
        date: day(today(), -int(0, 12)),
        contact: type === 'Purchase' ? 'Supplier' : type === 'Sale' ? 'Buyer' : '',
        product: pick(['yam', 'rice']),
        warehouse,
        to: type === 'Transfer' ? pick(['a', 'b', 'c'].filter((w) => w !== warehouse)) : '',
        unit,
        units: unit === 'bags' ? int(1, 20) * 1000 : unit === 't' ? int(1, 3000) : int(1, 90000),
        bag: unit === 'bags' ? int(1, 100) : undefined,
        rate: 0,
        fee: 0,
        payments: [],
        note: '',
      }
      if (t.contact) {
        t.rate = int(1, 5000000)
        t.fee = rand() < 0.5 ? int(0, 900000) : 0
      }
      db.entries.splice(int(0, db.entries.length), 0, t)
      const expected = fingerprint(legacyCalculate, db)
      assert.equal(fingerprint(calculate, db), expected)
      if (expected.startsWith('throws')) {
        db.entries.splice(db.entries.indexOf(t), 1)
        rejected++
      } else accepted++
    }
    validate(db)
  }
  assert.ok(accepted > 400 && rejected > 150, `accepted ${accepted}, rejected ${rejected}`)
})
test('calculate scales to a large ledger', () => {
  const { db, record } = setup()
  for (let i = 0; i < 4000; i++) {
    const date = day(today(), -Math.floor((4000 - i) / 20))
    record('Purchase', 5, { date })
    record('Sale', 3, { date })
    record('Transfer', 1, { date, to: 'b' })
  }
  const started = performance.now()
  const { stock } = calculate(db)
  assert.equal(stock[0].qty, 4000 * 2000)
  assert.ok(performance.now() - started < 10000, 'calculate is no longer near-linear')
})
test('impossible calendar dates are rejected with the date message', () => {
  for (const date of ['2025-13-45', '2025-02-30', '2025-00-10', '1899-12-31', day(today(), 1)]) {
    const { db, record } = setup()
    record('Purchase', 1, { date })
    assert.throws(() => validate(db), { constructor: Error, message: 'Enter a valid date up to today.' })
  }
})
