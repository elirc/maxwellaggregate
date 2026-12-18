import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blank, validate, calculate, id, today, day, sum, grams, total } from '../src/ledger.js'
import { money, maxWithdrawal, allUnits, displayDate } from '../src/ledger.js'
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
  assert.throws(() => validate(db), /Not enough /)
  sale.warehouse = 'a'
  sale.date = day(today(), -1)
  assert.throws(() => validate(db), /Not enough /)
  sale.date = today()
  assert.equal(validate(db).stock[0].qty, 0)
  db.entries.shift()
  assert.throws(() => validate(db), /Not enough /)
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
  assert.throws(() => validate(db), /Error: Not enough Yam at a on \d+ \w+ \d{4} for TX-\w+ — only 2\.5 kg in stock\.$/)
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
    assert.throws(() => validate(db), { constructor: Error, message: 'Enter a date between 1 Jan 1900 and today.' })
  }
})
test('money shows whole naira without decimals and other amounts with exactly two', () => {
  assert.equal(money(250140), '₦2,501.40')
  assert.equal(money(250100), '₦2,501')
  assert.equal(money(250105), '₦2,501.05')
  assert.equal(money(5), '₦0.05')
  assert.equal(money(0), '₦0')
  assert.equal(money(-250140), '−₦2,501.40')
  assert.equal(money(2485000000), '₦24,850,000')
  // Dates: one cached formatter per option set; an invalid or empty date shows nothing, never throws.
  assert.equal(displayDate('2026-12-18'), '18 Dec 2026')
  assert.equal(displayDate('2026-12-18', { month: 'short', year: 'numeric' }), 'Dec 2026')
  for (const bad of ['', '2026-13-45', undefined]) assert.equal(displayDate(bad), '')
})
// The draft as the trade form builds it: same id when editing, so it keeps its place.
const kg = (t, n) => ({ ...t, unit: 'kg', units: n })
test('maxWithdrawal: a new sale can take the stock at its warehouse', () => {
  const { db, record } = setup()
  record('Purchase', 10)
  record('Purchase', 5, { warehouse: 'b' })
  const draft = { ...record('Sale', 1), id: 'draft' }
  db.entries.pop()
  assert.equal(maxWithdrawal(db, draft), 10000)
  assert.equal(maxWithdrawal(db, { ...draft, warehouse: 'b' }), 5000)
  assert.equal(maxWithdrawal(db, { ...draft, product: 'none' }), 0)
})
test('maxWithdrawal: a backdated sale only gets what later entries leave', () => {
  const { db, record } = setup()
  record('Purchase', 10, { date: day(today(), -10) })
  record('Purchase', 6, { date: day(today(), -2) })
  record('Sale', 7, { date: day(today(), -1) })
  const draft = { ...record('Sale', 1, { date: day(today(), -5) }), id: 'draft' }
  db.entries.pop()
  // Current stock is 9 kg, but on day -5 only 10 kg exist and the later sale needs 7 of the 16.
  assert.equal(validate(db).stock[0].qty, 9000)
  assert.equal(maxWithdrawal(db, draft), 9000)
  db.entries.push(kg(draft, 9000))
  validate(db)
  db.entries.at(-1).units = 9001
  assert.throws(() => validate(db), /Not enough /)
  db.entries.pop()
  // Before the first purchase nothing is available; on the same day as a new purchase, entry order
  // puts the new draft last, so it can use that day's purchase.
  assert.equal(maxWithdrawal(db, { ...draft, date: day(today(), -11) }), 0)
  assert.equal(maxWithdrawal(db, { ...draft, date: day(today(), -2) }), 9000)
})
test('maxWithdrawal: editing a transfer whose stock was sold at the destination', () => {
  const { db, record } = setup()
  record('Purchase', 10, { date: day(today(), -3) })
  const transfer = record('Transfer', 6, { date: day(today(), -2), to: 'b' })
  record('Sale', 4, { date: day(today(), -1), warehouse: 'b' })
  validate(db)
  // Without the transfer the downstream sale fails, and current stock at a is only 4 kg.
  assert.throws(() => calculate({ ...db, entries: db.entries.filter((e) => e.id !== transfer.id) }))
  assert.equal(maxWithdrawal(db, transfer), 10000)
  // A later loss at the source caps the transfer; the destination sale needs at least 4 kg.
  record('Loss', 3, { date: day(today(), -1) })
  assert.equal(maxWithdrawal(db, transfer), 7000)
  assert.equal(maxWithdrawal(db, { ...transfer, to: 'a', warehouse: 'b' }), 0)
})
test('maxWithdrawal: an edited sale keeps its place among same-day entries', () => {
  const { db, record } = setup()
  record('Purchase', 5)
  const sale = record('Sale', 2)
  record('Purchase', 5)
  record('Loss', 6)
  // In place the sale sees only the first 5 kg and must leave 6 kg for the loss: 4 kg.
  // A new sale goes after the loss, where 2 kg remain.
  assert.equal(maxWithdrawal(db, sale), 4000)
  assert.equal(maxWithdrawal(db, { ...sale, id: 'new' }), 2000)
  db.entries.splice(3, 1)
  assert.equal(maxWithdrawal(db, sale), 5000)
  assert.equal(maxWithdrawal(db, { ...sale, id: 'new' }), 8000)
})
test('maxWithdrawal agrees with validate on random ledgers', () => {
  let seed = 7
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
  const int = (a, b) => a + Math.floor(rand() * (b - a + 1))
  const pick = (list) => list[int(0, list.length - 1)]
  let checked = 0
  for (let run = 0; run < 40; run++) {
    const { db, record } = setup()
    db.warehouses.push({ name: 'c', address: '', id: 'c' })
    for (let step = 0; step < 25; step++) {
      const type = rand() < 0.45 ? 'Purchase' : pick(['Sale', 'Transfer', 'Loss'])
      const warehouse = pick(['a', 'b', 'c'])
      const t = record(type, int(1, 40), {
        date: day(today(), -int(0, 8)),
        warehouse,
        to: type === 'Transfer' ? pick(['a', 'b', 'c'].filter((w) => w !== warehouse)) : '',
      })
      try {
        validate(db)
      } catch {
        db.entries.splice(db.entries.indexOf(t), 1)
      }
    }
    const withdrawals = db.entries.filter((e) => e.type !== 'Purchase')
    for (const t of [...withdrawals, { ...withdrawals[0], id: 'new' }].filter((x) => x?.type)) {
      const at = (g) => {
        const draft = kg(t, g)
        const index = db.entries.findIndex((e) => e.id === t.id)
        const entries = index < 0 ? [...db.entries, draft] : db.entries.with(index, draft)
        try {
          calculate({ ...db, entries })
          return true
        } catch {
          return false
        }
      }
      const max = maxWithdrawal(db, t)
      if (max) assert.ok(at(max) && !at(max + 1), 'max ' + max)
      else assert.ok(!at(1), 'zero') // a new draft goes last, so 1 g works whenever anything does
      if (t.id !== 'new') assert.ok(max >= grams(t), 'existing quantity stays valid')
      checked++
    }
  }
  assert.ok(checked > 100, 'checked ' + checked)
})
test('allUnits keeps whole bags or tonnes, else switches to kilograms', () => {
  assert.deepEqual(allUnits(150000, 'bags', 50), { unit: 'bags', units: 3000 })
  assert.deepEqual(allUnits(120000, 'bags', 50), { unit: 'kg', units: 120000 })
  assert.deepEqual(allUnits(30000, 'bags', 50), { unit: 'kg', units: 30000 })
  assert.deepEqual(allUnits(2500000, 't', 50), { unit: 't', units: 2500 })
  assert.deepEqual(allUnits(2500500, 't', 50), { unit: 'kg', units: 2500500 })
  assert.deepEqual(allUnits(1234, 'kg', 50), { unit: 'kg', units: 1234 })
  for (const [g, unit, bag] of [[150000, 'bags', 50], [2500000, 't'], [1234, 'kg']]) {
    const r = allUnits(g, unit, bag)
    assert.equal(grams({ ...r, bag }), g)
  }
})
