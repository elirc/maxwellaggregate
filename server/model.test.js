// Round-2 data model: normalize(), the optional fields, due dates, expenses, old-data compatibility,
// maxWithdrawal against an independent check, and demo data across many dates.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { blank, validate, calculate, normalize, maxWithdrawal, today, day, sum, grams } from '../src/ledger.js'
import { expenseCategories, MAX_DUE } from '../src/ledger.js'
import { aging, overdue, priceStats, stockHealth, monthly, profitAndLoss, balanceOf } from '../src/insights.js'
import { demo } from './demo.js'

// A ledger exported before round 2 (generated from commit e9b9e7a's demo, plus the quirks the old
// trade form saved: `bag: 50` on kg trades and a stale `to` on a sale). It must always load.
const fixture = () => JSON.parse(readFileSync(new URL('./fixtures/v1-backup.json', import.meta.url)))

function setup() {
  const db = blank()
  db.warehouses = [
    { id: 'a', name: 'A', address: '' },
    { id: 'b', name: 'B', address: '' },
  ]
  db.products = [{ id: 'yam', name: 'Yam', threshold: 0 }]
  db.contacts = [
    { id: 'S', name: 'Supplier', role: 'Supplier', phone: '', address: '' },
    { id: 'B', name: 'Buyer', role: 'Buyer', phone: '', address: '' },
  ]
  let n = 0
  function record(type, kg, other = {}) {
    const contact = type === 'Purchase' ? 'S' : type === 'Sale' ? 'B' : ''
    const t = {
      id: 'e' + n++,
      type,
      date: today(),
      contact,
      product: 'yam',
      warehouse: 'a',
      to: '',
      unit: 'kg',
      units: kg * 1000,
      rate: contact ? 10000 : 0,
      fee: 0,
      payments: [],
      note: '',
      ...other,
    }
    db.entries.push(t)
    return t
  }
  return { db, record }
}
const message = (fn) => {
  try {
    fn()
  } catch (error) {
    return error.message
  }
  return 'valid'
}

test('the old-schema fixture validates as is and after normalize, with the same figures', () => {
  const old = fixture()
  assert.equal(old.expenses, undefined)
  assert.ok(old.entries.some((e) => e.unit === 'kg' && e.bag === 50))
  const before = validate(old)
  assert.equal(sum(before.stock, (p) => p.qty), 24850000)
  const db = normalize(old)
  const after = validate(db)
  assert.deepEqual(after.rows.map((r) => [r.id, r.qty, r.value, r.cost, r.profit, r.due]), before.rows.map((r) => [r.id, r.qty, r.value, r.cost, r.profit, r.due]))
  assert.deepEqual(db.expenses, [])
  assert.equal(db.profile.bank, '')
  assert.ok(db.contacts.every((c) => c.terms === 0 && c.limit === 0))
  assert.ok(db.products.every((p) => p.unit === 'kg' && p.bag === 50))
  assert.ok(db.entries.every((e) => e.dueDate === '' && (e.unit === 'bags' || !('bag' in e))))
  assert.ok(db.entries.every((e) => e.type === 'Transfer' || e.to === ''))
  assert.ok(after.rows.every((r) => r.dueDate === '' && !r.overdue && r.daysOverdue === 0))
  assert.deepEqual(after.expenses, [])
  // Idempotent, and the input is not modified.
  assert.deepEqual(normalize(db), db)
  assert.deepEqual(old, fixture())
})

test('normalize drops unknown keys, keeps known ones and passes malformed parts through', () => {
  const { db, record } = setup()
  db.junk = [1]
  db.profile.logo = 'x'
  db.contacts[0].nickname = 'y'
  db.contacts[1].terms = 30
  record('Purchase', 1, { extra: 'z'.repeat(1000), bag: { evil: 1 }, to: 'b', dueDate: day(today(), 7) })
  record('Purchase', 2, { unit: 'bags', units: 1000, bag: 2, payments: [{ id: 'p1', amount: 5, date: today(), method: 9 }] })
  record('Loss', 1, { dueDate: today(), to: 'b' })
  const n = normalize(db)
  assert.deepEqual(Object.keys(n).sort(), ['contacts', 'entries', 'expenses', 'products', 'profile', 'warehouses'])
  assert.equal('logo' in n.profile, false)
  assert.equal('nickname' in n.contacts[0], false)
  assert.equal(n.contacts[1].terms, 30)
  const [kg, bags, loss] = n.entries
  assert.equal('extra' in kg, false)
  assert.equal('bag' in kg, false) // only bag trades keep a bag weight
  assert.equal(kg.to, '') // only transfers keep a destination
  assert.equal(kg.dueDate, day(today(), 7))
  assert.equal(bags.bag, 2)
  assert.deepEqual(bags.payments, [{ id: 'p1', amount: 5, date: today() }])
  assert.equal(loss.dueDate, '')
  assert.equal(loss.to, '')
  validate(n)
  // Missing required fields stay missing; validate explains.
  assert.equal(message(() => validate(normalize({ ...db, entries: [{}] }))), 'Duplicate or invalid identifier.')
  for (const bad of [null, 'x', [], { profile: null }, { ...db, entries: 'x' }, { ...db, expenses: [null] }])
    assert.equal(message(() => validate(normalize(bad))), 'Invalid ledger format.')
})

test('validate checks every new optional field but accepts its absence', () => {
  const ok = () => {
    const s = setup()
    s.record('Purchase', 10)
    s.record('Sale', 1)
    return s.db
  }
  validate(ok())
  const cases = [
    [(db) => (db.profile.bank = 'b'.repeat(251)), 'The payment details can be at most 250 characters.'],
    [(db) => (db.profile.bank = 5), 'The payment details must be text.'],
    [(db) => (db.contacts[0].terms = 366), 'Payment terms are 0 to 365 days.'],
    [(db) => (db.contacts[0].terms = 1.5), 'Payment terms are 0 to 365 days.'],
    [(db) => (db.contacts[0].limit = -1), 'Enter a credit limit between ₦0 and ₦1,000,000,000,000.'],
    [(db) => (db.contacts[0].limit = '5'), 'Enter a credit limit between ₦0 and ₦1,000,000,000,000.'],
    [(db) => (db.products[0].unit = 'lb'), 'Choose kg, tonnes or bags.'],
    [(db) => (db.products[0].bag = 0), 'A bag weighs 1 to 1,000 kg.'],
    [(db) => (db.products[0].bag = 1001), 'A bag weighs 1 to 1,000 kg.'],
    [(db) => (db.entries[1].dueDate = day(today(), -1)), 'The due date must be a valid date on or after the trade date.'],
    [(db) => (db.entries[1].dueDate = '2026-02-30'), 'The due date must be a valid date on or after the trade date.'],
    [(db) => (db.entries[1].dueDate = '2100-01-02'), 'The due date must be a valid date on or after the trade date.'],
    [(db) => (db.entries[1].dueDate = null), 'The due date must be a valid date on or after the trade date.'],
    [(db) => db.entries.push({ ...db.entries[1], id: 'l', type: 'Loss', contact: '', rate: 0, dueDate: today() }), 'Only purchases and sales can have a due date.'],
    [(db) => db.entries.push({ ...db.entries[1], id: 'l', type: 'Loss', contact: '', rate: 0, fee: 100 }), 'Transfers and losses have no price, transport fee, payments or trading partner.'],
    [(db) => (db.entries[0].type = 'Gift'), 'Unknown transaction type.'],
    [(db) => (db.entries[0].unit = 'lb'), 'Choose kg, tonnes or bags.'],
    [(db) => (db.entries[0].note = 'n'.repeat(501)), 'The note can be at most 500 characters.'],
    [(db) => (db.contacts[0].role = 'Agent'), 'A contact must be a supplier or a buyer.'],
    // Messages name the field and state the allowed range.
    [(db) => (db.profile.business = ' '), 'Enter the business name.'],
    [(db) => (db.profile.name = ''), 'Enter your name.'],
    [(db) => (db.profile.name = 'n'.repeat(81)), 'Your name can be at most 80 characters.'],
    [(db) => (db.warehouses[0].name = ''), 'Enter the warehouse name.'],
    [(db) => (db.products[0].name = ' '), 'Enter the product name.'],
    [(db) => (db.contacts[0].name = ''), 'Enter the supplier name.'],
    [(db) => (db.contacts[1].name = null), 'Enter the buyer name.'],
    [(db) => (db.contacts[1].phone = 7), 'The phone number must be text.'],
    [(db) => (db.products[0].threshold = -1), 'Enter a low-stock level between 0 and 1,000,000,000 kg.'],
    [(db) => (db.entries[0].units = 0), 'Enter a quantity between 0.001 and 1,000,000,000 kg.'],
    [(db) => Object.assign(db.entries[0], { unit: 't', units: 1e13 }), 'Enter a quantity between 0.001 and 1,000,000,000 tonnes.'],
    [(db) => Object.assign(db.entries[0], { unit: 'bags', units: 1e12, bag: 50 }), 'Enter a quantity between 0.001 and 1,000,000,000 kg.'],
    [(db) => (db.entries[0].rate = 0), 'Enter a price between ₦0.01 and ₦1,000,000,000,000.'],
    [(db) => (db.entries[0].fee = -1), 'Enter a transport cost between ₦0 and ₦1,000,000,000,000.'],
    [(db) => Object.assign(db.entries[0], { units: 1, rate: 1 }), 'The trade total must be between ₦0.01 and ₦1,000,000,000,000. Check the quantity and price.'],
    [(db) => db.entries[0].payments.push({ id: 'p', amount: 0, date: today() }), 'Enter a payment between ₦0.01 and ₦1,000,000,000,000.'],
    [(db) => db.entries[1].payments.push({ id: 'p', amount: 1, date: day(today(), -1) }), 'A payment for TX-E1 is dated before the trade. Use the trade date or later.'],
    [(db) => (db.entries[0].date = '1899-12-31'), 'Enter a date between 1 Jan 1900 and today.'],
    [(db) => db.entries[0].payments.push({ id: 'p', amount: 100000001, date: today() }), 'Payments add up to more than the trade total.'],
    [(db) => (db.expenses = {}), 'Invalid ledger format.'],
    [(db) => db.expenses.push({ id: 'x', date: today(), category: 'Bribes', amount: 1, note: '' }), 'Choose an expense category.'],
    [(db) => db.expenses.push({ id: 'x', date: today(), category: 'Wages', amount: 0, note: '' }), 'Enter an expense amount between ₦0.01 and ₦1,000,000,000,000.'],
    [(db) => db.expenses.push({ id: 'x', date: today(), category: 'Wages', amount: 1.5, note: '' }), 'Enter an expense amount between ₦0.01 and ₦1,000,000,000,000.'],
    [(db) => db.expenses.push({ id: 'x', date: day(today(), 1), category: 'Wages', amount: 1, note: '' }), 'Enter a date between 1 Jan 1900 and today.'],
    [(db) => db.expenses.push({ id: 'e0', date: today(), category: 'Wages', amount: 1, note: '' }), 'Duplicate or invalid identifier.'],
    [(db) => db.expenses.push({ id: 'x', date: today(), category: 'Wages', amount: 1, note: 'n'.repeat(501) }), 'The note can be at most 500 characters.'],
  ]
  for (const [change, expected] of cases) {
    const db = ok()
    change(db)
    assert.equal(message(() => validate(db)), expected, change.toString())
  }
  // Valid values of every new field.
  const db = ok()
  Object.assign(db.profile, { bank: 'GTBank 0123456789' })
  Object.assign(db.contacts[1], { terms: 365, limit: 1e14 })
  Object.assign(db.products[0], { unit: 'bags', bag: 1000 })
  db.entries[1].dueDate = MAX_DUE
  db.entries[0].dueDate = ''
  delete db.entries[0].note // a missing note reads as empty
  db.expenses.push(...expenseCategories.map((category, i) => ({ id: 'x' + i, date: today(), category, amount: 1 + i, note: '' })))
  assert.equal(message(() => validate(db)), 'valid')
  // The bag weight only matters on bag trades, the destination only on transfers.
  db.entries[1].bag = 'stale'
  db.entries[1].to = 'nowhere'
  assert.equal(message(() => validate(db)), 'valid')
})

test('calculate marks overdue trades and lists expenses newest first', () => {
  const { db, record } = setup()
  record('Purchase', 10, { date: day(today(), -40), dueDate: day(today(), -10) }) // 10 days overdue
  record('Purchase', 10, { date: day(today(), -40), dueDate: today() }) // due today: not overdue
  const paid = record('Sale', 1, { date: day(today(), -30), dueDate: day(today(), -20) })
  paid.payments.push({ id: 'p', amount: 10000, date: day(today(), -25) })
  record('Sale', 1, { date: day(today(), -30), dueDate: day(today(), -20) })
  record('Sale', 1, { date: day(today(), -30) }) // no due date
  record('Transfer', 1, { to: 'b' })
  db.expenses = [
    { id: 'old', date: day(today(), -3), category: 'Wages', amount: 5, note: '' },
    { id: 'new-one', date: today(), category: 'Other', amount: 7, note: '' },
    { id: 'same-day', date: day(today(), -3), category: 'Rent and storage', amount: 9, note: '' },
  ]
  const { rows, expenses } = validate(db)
  const by = (id) => rows.find((r) => r.id === id)
  assert.deepEqual([by('e0').overdue, by('e0').daysOverdue, by('e0').dueDate], [true, 10, day(today(), -10)])
  assert.deepEqual([by('e1').overdue, by('e1').daysOverdue], [false, 0])
  assert.deepEqual([by('e2').overdue, by('e2').status], [false, 'Paid'])
  assert.deepEqual([by('e3').overdue, by('e3').daysOverdue, by('e3').status], [true, 20, 'Unpaid'])
  assert.deepEqual([by('e4').overdue, by('e4').dueDate], [false, ''])
  assert.deepEqual([by('e5').overdue, by('e5').dueDate], [false, ''])
  assert.deepEqual(expenses.map((x) => [x.id, x.ref]), [
    ['new-one', 'EX-NEW-ONE'],
    ['same-day', 'EX-SAME-DAY'],
    ['old', 'EX-OLD'],
  ])
  // A ledger from before expenses still calculates.
  delete db.expenses
  assert.deepEqual(calculate(db).expenses, [])
})

test('maxWithdrawal: moving an edited sale to a later date keeps its true limit', () => {
  const { db, record } = setup()
  record('Purchase', 10, { date: day(today(), -3) })
  const s1 = record('Sale', 4, { date: day(today(), -2) })
  record('Sale', 3, { date: day(today(), -1) })
  // Was 0 before round 2: the draft's own old copy was counted ahead of it.
  assert.equal(maxWithdrawal(db, { ...s1, date: day(today(), -1) }), 7000)
  assert.equal(maxWithdrawal(db, { ...s1, date: today() }), 7000)
  assert.equal(maxWithdrawal(db, s1), 7000)
})

// Independent check by direct calculate() runs. Feasible quantities form one interval (stock is
// linear in the draft quantity), so a positive answer g is right when g works and g + 1 does not.
// A zero answer is checked by trying every whole kilogram (all quantities here are whole kg).
function confirm(db, entry, got) {
  const index = db.entries.findIndex((e) => e.id === entry.id)
  const works = (g) => {
    const draft = { ...entry, unit: 'kg', units: g, rate: 0, fee: 0, payments: [], contact: '' }
    try {
      calculate({ ...db, entries: index < 0 ? [...db.entries, draft] : db.entries.with(index, draft) })
      return true
    } catch {
      return false
    }
  }
  if (got) return works(got) && !works(got + 1)
  const most = sum(db.entries, (e) => (e.type === 'Purchase' && e.product === entry.product ? grams(e) : 0))
  for (let g = 1000; g <= most; g += 1000) if (works(g)) return false
  return !works(1)
}
test('maxWithdrawal matches direct calculate() runs for edits that change date, place, product or type', () => {
  let seed = 3
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
  const int = (a, b) => a + Math.floor(rand() * (b - a + 1))
  const pick = (l) => l[int(0, l.length - 1)]
  const places = ['a', 'b', 'c']
  let checked = 0,
    positive = 0
  for (let run = 0; run < 60; run++) {
    const { db, record } = setup()
    db.warehouses.push({ id: 'c', name: 'C', address: '' })
    db.products.push({ id: 'rice', name: 'Rice', threshold: 0 })
    for (let step = 0; step < 18; step++) {
      const type = rand() < 0.45 ? 'Purchase' : pick(['Sale', 'Transfer', 'Loss'])
      const warehouse = pick(places)
      const t = record(type, int(1, 12), {
        date: day(today(), -int(0, 6)),
        warehouse,
        product: pick(['yam', 'rice']),
        to: type === 'Transfer' ? pick(places.filter((w) => w !== warehouse)) : '',
      })
      try {
        validate(db)
      } catch {
        db.entries.splice(db.entries.indexOf(t), 1)
      }
    }
    for (const t of db.entries.filter((e) => e.type !== 'Purchase')) {
      const w = pick(places)
      for (const v of [
        { ...t, date: day(today(), -int(0, 6)) },
        { ...t, warehouse: w, to: t.type === 'Transfer' ? pick(places.filter((x) => x !== w)) : '' },
        { ...t, product: t.product === 'yam' ? 'rice' : 'yam' },
        { ...t, type: 'Transfer', to: pick(places.filter((x) => x !== t.warehouse)) },
        { ...t, type: 'Sale' },
        { ...t, id: 'new', date: day(today(), -int(0, 6)) },
      ]) {
        const got = maxWithdrawal(db, { ...v, contact: '', to: v.to || '' })
        assert.ok(confirm(db, v, got), got + ' for ' + JSON.stringify(v))
        checked++
        if (got) positive++
      }
    }
  }
  assert.ok(checked > 400 && positive > 200, `checked ${checked}, positive ${positive}`)
})

test('maxWithdrawal stays linear on a long draw-down (was one calculate() per later sale)', () => {
  const { db, record } = setup()
  const n = 5000
  record('Purchase', 2 * n, { date: day(today(), -800) })
  for (let i = 0; i < n; i++) record('Sale', 1, { date: day(today(), -799 + Math.floor((i * 799) / n)) })
  const started = performance.now()
  assert.equal(maxWithdrawal(db, { ...db.entries[1], id: 'new', type: 'Loss', contact: '', rate: 0, date: day(today(), -800) }), n * 1000)
  assert.ok(performance.now() - started < 2000, 'maxWithdrawal took ' + (performance.now() - started) + ' ms')
})

test('validate stays fast on a 20,000-entry ledger', () => {
  const { db, record } = setup()
  for (let i = 0; i < 100; i++) db.contacts.push({ id: 'c' + i, name: 'C' + i, role: 'Buyer', phone: '', address: '' })
  for (let i = 0; i < 10000; i++) {
    const date = day(today(), -Math.floor((10000 - i) / 14))
    record('Purchase', 3, { date, payments: [{ id: 'p' + i, amount: 30000, date }] })
    record('Sale', 2, { date, contact: 'c' + (i % 100) })
  }
  const started = performance.now()
  assert.equal(validate(db).stock[0].qty, 10000 * 1000)
  assert.ok(performance.now() - started < 8000, 'validate took ' + (performance.now() - started) + ' ms')
})

test('demo data is valid with content on every screen across the year, at both WAT midnight edges', () => {
  const real = Date.now
  const start = Date.parse('2026-01-01T00:00:00Z')
  try {
    // Every 13th day for two years (about 60 dates), plus month starts and a leap day.
    const instants = []
    for (let d = 0; d < 730; d += 13) instants.push(start + d * 86400000)
    for (const iso of ['2027-03-01', '2028-02-29', '2028-03-01', '2026-12-31', '2027-01-01'])
      instants.push(Date.parse(iso + 'T00:00:00Z') - 3600000, Date.parse(iso + 'T22:59:00Z'))
    for (const instant of instants) {
      Date.now = () => instant
      const label = today()
      const db = demo()
      const { rows, stock } = validate(db)
      assert.equal(sum(stock, (p) => p.qty), 24850000, label)
      assert.equal(stock[0].qty, 9000000, label)
      assert.deepEqual(normalize(db), db, label)
      const { receivable, payable } = aging(rows)
      assert.ok(receivable.buckets.filter(Boolean).length >= 3, label)
      assert.ok(payable.buckets.filter(Boolean).length >= 2, label)
      assert.ok(overdue(rows).receivable.rows.length > 0, label)
      assert.ok(rows.some((r) => r.type === 'Sale' && r.date.startsWith(label.slice(0, 7))), label)
      for (const p of db.products) assert.ok(priceStats(rows, p.id).margin > 0, label + p.name)
      const sunrise = db.contacts.find((c) => c.name === 'Sunrise Feeds')
      const owed = sum(rows.filter((r) => r.contact === sunrise.id), (r) => r.due)
      assert.ok(owed > 0.8 * sunrise.limit && owed <= sunrise.limit, label)
      // A believable story: one buyer just over its limit, fresh stock except one slow batch,
      // profitable months, and this month comparable with the same days of last month.
      const golden = db.contacts.find((c) => c.name === 'Golden Mills Ltd')
      assert.ok(balanceOf(rows, golden.id) > golden.limit && balanceOf(rows, golden.id) < 1.15 * golden.limit, label)
      const { expenses } = calculate(db)
      const health = stockHealth(rows, stock)
      for (const h of health)
        if (h.product.name === 'Sesame') assert.equal(h.oldestAge, 120, label)
        else assert.ok(h.oldestAge <= 90, label + ' ' + h.product.name + ' ' + h.oldestAge)
      const months = monthly(rows, expenses, day(label, -330), label)
      assert.ok(months.filter((m) => m.net < 0).length <= 1, label)
      const from = label.slice(0, 8) + '01'
      const back = new Date(from + 'T00:00Z')
      back.setUTCMonth(back.getUTCMonth() - 1)
      const lastFrom = back.toISOString().slice(0, 10),
        lastTo = [lastFrom.slice(0, 8) + label.slice(8), day(from, -1)].sort()[0]
      const now = profitAndLoss(rows, expenses, from, label),
        before = profitAndLoss(rows, expenses, lastFrom, lastTo)
      assert.ok(Math.abs(now.sales / before.sales - 1) <= 0.4, label + ' sales vs last month')
      assert.ok(db.expenses.some((x) => x.date.startsWith(label.slice(0, 7))), label)
    }
  } finally {
    Date.now = real
  }
})

test('demo data has a fuller season: 8 products, 3 stores, bags and tonnes, every expense type in use', () => {
  const db = demo()
  const { rows } = validate(db)
  assert.equal(db.products.length, 8)
  assert.deepEqual(db.warehouses.map((w) => w.name), ['Kano Central', 'Kaduna Depot', 'Zaria Store'])
  assert.ok(['kg', 't', 'bags'].every((u) => db.entries.some((e) => e.unit === u)))
  assert.ok(rows.some((r) => r.type === 'Transfer' && r.location.name === 'Kaduna Depot' && r.destination.name === 'Kano Central'))
  assert.ok(rows.some((r) => r.type === 'Loss' && /fumigation/.test(r.note)))
  assert.ok(rows.some((r) => r.location.name === 'Zaria Store'))
  const used = new Set(db.expenses.map((x) => x.category))
  assert.ok(expenseCategories.filter((c) => used.has(c)).length >= 8, [...used].join())
  assert.ok(db.contacts.some((c) => c.terms > 0) && db.contacts.some((c) => c.limit > 0))
  assert.ok(db.profile.bank)
})
