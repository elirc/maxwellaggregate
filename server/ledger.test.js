import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blank, validate, id, today, day, sum } from '../src/ledger.js'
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
