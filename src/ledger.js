export const today = () => new Date(Date.now() + 3600000).toISOString().slice(0, 10)
export const day = (iso, n) => new Date(Date.parse(iso) + n * 86400000).toISOString().slice(0, 10)
export const sum = (rows, fn) => rows.reduce((a, b) => a + fn(b), 0)
export const types = ['Purchase', 'Sale', 'Transfer', 'Loss']
export const id = () => crypto.randomUUID()
// Formatters are built once: toLocaleString() with options builds a new Intl formatter on every
// call, which cost about 0.25 ms per amount and 0.7 ms per date and dominated table rendering.
const quantity = new Intl.NumberFormat('en-NG', { maximumFractionDigits: 3 }),
  whole = new Intl.NumberFormat('en-NG', { minimumFractionDigits: 0, maximumFractionDigits: 0 }),
  kobo = new Intl.NumberFormat('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const num = (n) => quantity.format(n)
// Whole naira show no decimals (₦2,501); anything else shows exactly two (₦2,501.40).
const naira = (k) => (k % 100 ? kobo : whole).format(Math.abs(k) / 100)
export const money = (k) => (k < 0 ? '−' : '') + '₦' + naira(k)
const dateFormats = new Map()
const DATE = { day: 'numeric', month: 'short', year: 'numeric' }
export function displayDate(d, options = DATE) {
  const key = options === DATE ? '' : JSON.stringify(options)
  let format = dateFormats.get(key)
  if (!format)
    dateFormats.set(key, (format = new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' })))
  // Intl throws on an invalid date (toLocaleDateString said "Invalid Date"): show nothing instead,
  // so a cleared date field can never crash a view.
  const at = new Date(d + 'T12:00Z')
  return Number.isNaN(at.getTime()) ? '' : format.format(at)
}
export const unitTypes = ['kg', 't', 'bags']
// Operating costs outside trades. Transport on a trade stays on the trade (`fee`).
export const expenseCategories = [
  'Labour and loading',
  'Rent and storage',
  'Levies and market fees',
  'Fumigation and treatment',
  'Fuel and vehicle',
  'Wages',
  'Packaging and bags',
  'Phone and data',
  'Other',
]
// Latest due date accepted on a trade.
export const MAX_DUE = '2100-01-01'
export function blank() {
  return {
    profile: { business: 'My business', name: 'Owner', phone: '', address: '', bank: '' },
    warehouses: [{ id: id(), name: 'Main warehouse', address: '' }],
    products: [],
    contacts: [],
    entries: [],
    expenses: [],
  }
}

// A copy with every optional field filled with its default and unknown keys dropped, so stored
// ledgers only ever hold known fields. Old ledgers (no expenses, due dates, terms, limits, product
// units or bank details) come back complete. Malformed parts are passed through unchanged for
// validate() to reject with a clear message.
const pick = (source, defaults) => {
  const out = {}
  for (const key in defaults) {
    const value = Object.hasOwn(source, key) ? source[key] : defaults[key]
    if (value !== undefined) out[key] = value
  }
  return out
}
const each = (list, fn) => (Array.isArray(list) ? list.map((x) => (object(x) ? fn(x) : x)) : list)
export function normalize(db) {
  if (!object(db)) return db
  const trade = (t) => t.type === 'Purchase' || t.type === 'Sale'
  return {
    profile: object(db.profile)
      ? pick(db.profile, { business: undefined, name: undefined, phone: '', address: '', bank: '' })
      : db.profile,
    warehouses: each(db.warehouses, (w) => pick(w, { id: undefined, name: undefined, address: '' })),
    products: each(db.products, (p) =>
      pick(p, { id: undefined, name: undefined, threshold: 0, unit: 'kg', bag: 50 }),
    ),
    contacts: each(db.contacts, (c) =>
      pick(c, {
        id: undefined,
        name: undefined,
        role: undefined,
        phone: '',
        address: '',
        terms: 0,
        limit: 0,
      }),
    ),
    entries: each(db.entries, (t) => {
      const e = pick(t, {
        id: undefined,
        type: undefined,
        date: undefined,
        product: undefined,
        warehouse: undefined,
        contact: '',
        to: '',
        unit: undefined,
        units: undefined,
        bag: undefined,
        rate: 0,
        fee: 0,
        payments: [],
        note: '',
        dueDate: '',
      })
      // A destination only means something on a transfer and a bag weight only for bags.
      if (e.type !== 'Transfer') e.to = ''
      if (e.unit !== 'bags') delete e.bag
      if (!trade(e)) e.dueDate = ''
      e.payments = each(e.payments, (p) => pick(p, { id: undefined, amount: undefined, date: undefined }))
      return e
    }),
    expenses: each(db.expenses ?? [], (x) =>
      pick(x, { id: undefined, date: undefined, category: undefined, amount: undefined, note: '' }),
    ),
  }
}

function check(ok, reason = 'Invalid ledger data.') {
  if (!ok) throw new Error(reason)
}
// `what` names the field, e.g. 'the product name', so messages say which one is wrong.
const capital = (text) => text[0].toUpperCase() + text.slice(1)
function str(value, max, what, required = false) {
  const text = typeof value === 'string'
  check(text && (!required || value.trim()), required ? `Enter ${what}.` : `${capital(what)} must be text.`)
  check(value.length <= max, `${capital(what)} can be at most ${num(max)} characters.`)
}
const optional = (value, fn) => value === undefined || fn(value)
const MAX_KOBO = 1e14,
  MAX_GRAMS = 1e12
// Whole kobo from min to ₦1,000,000,000,000; the message states the range in naira.
function amount(v, what, min = 1) {
  check(integer(v, min, MAX_KOBO), `Enter ${what} between ${money(min)} and ${money(MAX_KOBO)}.`)
}
// Thousandths of a unit (grams for kg; kg for tonnes; 1/1000 bag), stated in the unit.
const unitNames = { kg: 'kg', t: 'tonnes', bags: 'bags' }
function units(v, unit) {
  check(
    integer(v, 1, MAX_GRAMS),
    `Enter a quantity between 0.001 and ${num(MAX_GRAMS / 1000)} ${unitNames[unit]}.`,
  )
}
const realDate = (v) =>
  typeof v === 'string' &&
  /^\d{4}-\d\d-\d\d$/.test(v) &&
  v >= '1900-01-01' &&
  !Number.isNaN(Date.parse(v)) &&
  day(v, 0) === v
function date(v, max = today()) {
  check(realDate(v) && v <= max, 'Enter a date between 1 Jan 1900 and today.')
}
export function total(t) {
  const value = Number((BigInt(t.units) * BigInt(t.rate) + 500n) / 1000n)
  return value
}
export function grams(t) {
  return t.units * (t.unit === 'bags' ? t.bag : t.unit === 't' ? 1000 : 1)
}
const object = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
function integer(v, min, max) {
  return Number.isSafeInteger(v) && v >= min && v <= max
}
export function validate(db) {
  // Shape checks first, so malformed input (e.g. a foreign JSON backup) fails with a clear message
  // rather than a TypeError deep inside the loops below.
  check(object(db) && object(db.profile), 'Invalid ledger format.')
  const now = today()
  const { profile, warehouses, products, contacts, entries } = db
  const expenses = db.expenses ?? []
  for (const list of [warehouses, products, contacts, entries, expenses])
    check(Array.isArray(list) && list.every(object), 'Invalid ledger format.')
  for (const t of entries)
    check(Array.isArray(t.payments) && t.payments.every(object), 'Invalid ledger format.')
  str(profile.business, 80, 'the business name', true)
  str(profile.name, 80, 'your name', true)
  str(profile.phone, 40, 'the phone number')
  str(profile.address, 250, 'the address')
  optional(profile.bank, (v) => str(v, 250, 'the payment details'))
  check(warehouses.length, 'Keep at least one warehouse.')
  const ids = new Set(),
    names = new Set()
  // Dates repeat a lot across entries and payments: check each distinct string once.
  const dates = new Set()
  function past(v) {
    if (dates.has(v)) return
    date(v, now)
    dates.add(v)
  }
  function unique(e) {
    check(
      typeof e.id === 'string' && e.id.length <= 80 && /^[\w-]+$/.test(e.id) && !ids.has(e.id),
      'Duplicate or invalid identifier.',
    )
    ids.add(e.id)
  }
  for (const list of [warehouses, products, contacts]) {
    for (const e of list) {
      unique(e)
      str(
        e.name,
        80,
        list === warehouses
          ? 'the warehouse name'
          : list === products
            ? 'the product name'
            : e.role === 'Buyer'
              ? 'the buyer name'
              : e.role === 'Supplier'
                ? 'the supplier name'
                : 'the contact name',
        true,
      )
      const key = [
        list === warehouses ? 'warehouse' : list === products ? 'product' : e.role,
        e.name.trim().toLowerCase(),
      ].join(':')
      check(!names.has(key), 'This name is already in use.')
      names.add(key)
      if (list === products) {
        check(
          integer(e.threshold, 0, MAX_GRAMS),
          `Enter a low-stock level between 0 and ${num(MAX_GRAMS / 1000)} kg.`,
        )
        optional(e.unit, (v) => check(unitTypes.includes(v), 'Choose kg, tonnes or bags.'))
        optional(e.bag, (v) => check(integer(v, 1, 1000), 'A bag weighs 1 to 1,000 kg.'))
      } else str(e.address, 250, 'the address')
      if (list === contacts) {
        check(['Supplier', 'Buyer'].includes(e.role), 'A contact must be a supplier or a buyer.')
        str(e.phone, 40, 'the phone number')
        optional(e.terms, (v) => check(integer(v, 0, 365), 'Payment terms are 0 to 365 days.'))
        optional(e.limit, (v) => amount(v, 'a credit limit', 0))
      }
    }
  }
  const product = new Set(products.map((x) => x.id)),
    warehouse = new Set(warehouses.map((x) => x.id)),
    role = new Map(contacts.map((x) => [x.id, x.role]))
  for (const t of entries) {
    unique(t)
    check(types.includes(t.type), 'Unknown transaction type.')
    past(t.date)
    optional(t.note, (v) => str(v, 500, 'the note'))
    check(product.has(t.product), 'Select a product.')
    check(warehouse.has(t.warehouse), 'Select a warehouse.')
    check(unitTypes.includes(t.unit), 'Choose kg, tonnes or bags.')
    units(t.units, t.unit)
    if (t.unit === 'bags') {
      check(t.units % 1000 === 0, 'Enter a whole number of bags.')
      check(integer(t.bag, 1, 1000), 'A bag weighs 1 to 1,000 kg.')
    }
    check(
      integer(grams(t), 1, MAX_GRAMS),
      `Enter a quantity between 0.001 and ${num(MAX_GRAMS / 1000)} kg.`,
    )
    if (t.type === 'Transfer')
      check(warehouse.has(t.to) && t.to !== t.warehouse, 'Select a different destination.')
    if (t.type === 'Purchase' || t.type === 'Sale') {
      check(
        role.get(t.contact) === (t.type === 'Purchase' ? 'Supplier' : 'Buyer'),
        'Select the trading partner.',
      )
      amount(t.rate, 'a price')
      check(
        integer(total(t), 1, MAX_KOBO),
        `The trade total must be between ${money(1)} and ${money(MAX_KOBO)}. Check the quantity and price.`,
      )
      amount(t.fee, 'a transport cost', 0)
      optional(t.dueDate, (v) =>
        check(
          v === '' || (realDate(v) && v >= t.date && v <= MAX_DUE),
          'The due date must be a valid date on or after the trade date.',
        ),
      )
      for (const p of t.payments) {
        unique(p)
        amount(p.amount, 'a payment')
        past(p.date)
        check(
          p.date >= t.date,
          `A payment for TX-${t.id.slice(0, 8).toUpperCase()} is dated before the trade. Use the trade date or later.`,
        )
      }
      check(
        sum(t.payments, (p) => p.amount) <= total(t),
        'Payments add up to more than the trade total.',
      )
    } else {
      check(
        t.rate === 0 && t.fee === 0 && t.payments.length === 0 && !t.contact,
        'Transfers and losses have no price, transport fee, payments or trading partner.',
      )
      check(!t.dueDate, 'Only purchases and sales can have a due date.')
    }
  }
  for (const x of expenses) {
    unique(x)
    past(x.date)
    check(expenseCategories.includes(x.category), 'Choose an expense category.')
    amount(x.amount, 'an expense amount')
    optional(x.note, (v) => str(v, 500, 'the note'))
  }
  return calculate(db)
}
// Amounts use kobo, stock uses grams. Consume the oldest available lot at the source.
// Last withdrawal takes all residual kobo, avoiding cumulative rounding drift.
// Each warehouse+product pair keeps its own queue of open lots, ordered by purchase date then entry
// order (a transferred lot keeps its purchase's place). Exhausted lots are dropped from the front,
// so a withdrawal only walks the lots it consumes. Dates are compared as plain strings: ISO dates
// sort correctly and localeCompare (ICU collation) is far slower.
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
const before = (a, b) =>
  a.source.date < b.source.date ||
  (a.source.date === b.source.date && a.source.sequence < b.source.sequence)
export function calculate(db) {
  const lots = [],
    rows = [],
    queues = new Map(),
    catalog = new Map([...db.products, ...db.contacts, ...db.warehouses].map((e) => [e.id, e]))
  function queue(warehouse, product) {
    const key = warehouse + ' ' + product
    let q = queues.get(key)
    if (!q) queues.set(key, (q = []))
    return q
  }
  function open(lot) {
    lots.push(lot)
    const q = queue(lot.warehouse, lot.source.product)
    // Insert after every lot that does not sort after it, matching a stable sort of creation order.
    let lo = 0,
      hi = q.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (before(lot, q[mid])) hi = mid
      else lo = mid + 1
    }
    q.splice(lo, 0, lot)
  }
  const entries = db.entries
    .map((t, i) => ({ ...t, sequence: i, ref: 'TX-' + t.id.slice(0, 8).toUpperCase() }))
    .sort((a, b) => compare(a.date, b.date))
  const now = today(),
    nowTime = Date.parse(now)
  for (const t of entries) {
    const qty = grams(t),
      value = total(t),
      paid = sum(t.payments, (p) => p.amount),
      due = value - paid,
      dueDate = (t.type === 'Purchase' || t.type === 'Sale') && t.dueDate ? t.dueDate : '',
      overdue = due > 0 && !!dueDate && dueDate < now
    const row = {
      ...t,
      qty,
      value,
      paid,
      due,
      status: paid === value ? 'Paid' : paid ? 'Partial' : 'Unpaid',
      dueDate,
      overdue,
      daysOverdue: overdue ? Math.round((nowTime - Date.parse(dueDate)) / 86400000) : 0,
      sources: [],
      cost: 0,
      profit: 0,
      item: catalog.get(t.product),
      person: catalog.get(t.contact),
      location: catalog.get(t.warehouse),
      destination: catalog.get(t.to),
    }
    if (t.type === 'Purchase') {
      open({ source: row, warehouse: t.warehouse, qty, cost: value + t.fee })
    } else {
      let left = qty,
        spent = 0
      const available = queue(t.warehouse, t.product)
      for (const l of available) {
        const used = Math.min(left, l.qty)
        const cost = Number(
          (BigInt(l.cost) * BigInt(used) + BigInt(Math.floor(l.qty / 2))) / BigInt(l.qty),
        )
        l.qty -= used
        l.cost -= cost
        left -= used
        if (!l.qty) spent++
        row.sources.push({ source: l.source, qty: used, cost })
        row.cost += cost
        if (!left) break
      }
      available.splice(0, spent)
      if (t.type === 'Transfer')
        for (const { source, qty, cost } of row.sources)
          open({ source, warehouse: t.to, qty, cost })
      // Build the message only on failure: Intl date/number formatting dominated calculate() time.
      // The extra fields say which withdrawal failed and by how much, for maxWithdrawal() below.
      if (left)
        throw Object.assign(
          new Error(
            `Not enough ${row.item.name} at ${row.location.name} on ${displayDate(t.date)} for ${row.ref} — only ${num((qty - left) / 1000)} kg in stock.`,
          ),
          {
            entry: t.id,
            warehouse: t.warehouse,
            product: t.product,
            position: rows.length,
            shortfall: left,
          },
        )
      if (t.type === 'Sale') row.profit = value - row.cost - t.fee
    }
    rows.push(row)
  }
  const remaining = lots.filter((l) => l.qty),
    byProduct = new Map(db.products.map((p) => [p.id, []]))
  for (const l of remaining) byProduct.get(l.source.product)?.push(l)
  const stock = db.products.map((p) => {
    const batches = byProduct.get(p.id)
    return { ...p, batches, qty: sum(batches, (l) => l.qty), cost: sum(batches, (l) => l.cost) }
  })
  // Operating expenses sit outside stock and trades; newest first like rows.
  const expenses = (db.expenses ?? [])
    .map((x, i) => ({ ...x, sequence: i, ref: 'EX-' + x.id.slice(0, 8).toUpperCase() }))
    .sort((x, y) => compare(y.date, x.date) || y.sequence - x.sequence)
  return { rows: rows.reverse(), stock, lots: remaining, catalog, expenses }
}

// The most grams a draft withdrawal (Sale, Transfer or Loss; new or an edit of an existing entry)
// can take at its date, warehouse and product while the whole ledger still validates, including
// later entries that depend on that stock. A new draft goes last among its date (entry order); an
// edit keeps its position. Returns 0 when no quantity works.
//
// Only quantities decide whether a ledger validates (costs never fail), and every stock level is
// linear in the draft quantity g: a + b·g with b = −1 at the draft's warehouse after it, +1 at a
// transfer's destination, 0 elsewhere. One pass in processing order turns each withdrawal into a
// bound on g (later withdrawals at the source cap it, destination withdrawals set a floor, the
// draft needs g ≤ its opening stock) and the answer is the cap if the floor fits under it. This
// replaces repeated calculate() runs, which took one run per later withdrawal (quadratic time).
export function maxWithdrawal(db, entry) {
  const index = db.entries.findIndex((e) => e.id === entry.id)
  const list = index < 0 ? [...db.entries, entry] : db.entries.with(index, entry)
  const at = index < 0 ? list.length - 1 : index
  // Processing order as in calculate(): date, then entry order.
  const order = list.map((_, i) => i).sort((i, j) => compare(list[i].date, list[j].date) || i - j)
  const level = new Map() // warehouse + product → [constant grams, coefficient of g]
  let floor = 1,
    cap = Infinity
  for (const i of order) {
    const e = list[i],
      draft = i === at,
      key = e.warehouse + ' ' + e.product,
      [a, b] = level.get(key) || [0, 0]
    if (e.type === 'Purchase' && !draft) {
      level.set(key, [a + grams(e), b])
      continue
    }
    const q = draft ? 0 : grams(e),
      k = draft ? 1 : 0
    // Stock before this withdrawal must cover it: a + b·g ≥ q + k·g, i.e. (b − k)·g ≥ q − a.
    const coefficient = b - k,
      needed = q - a
    if (coefficient === 0) {
      if (needed > 0) return 0 // fails whatever the draft takes
    } else if (coefficient > 0) floor = Math.max(floor, Math.ceil(needed / coefficient))
    else cap = Math.min(cap, Math.floor(needed / coefficient))
    level.set(key, [a - q, b - k])
    if (e.type === 'Transfer') {
      const to = e.to + ' ' + e.product,
        [c, d] = level.get(to) || [0, 0]
      level.set(to, [c + q, d + k])
    }
  }
  return cap >= floor && cap > 0 && cap !== Infinity ? cap : 0
}
// Quantity fields for "use all available": keep bags or tonnes when the amount is a whole number of
// bags or kilograms, otherwise switch to kilograms (grams precision) so nothing is left behind.
export function allUnits(available, unit, bag) {
  if (unit === 'bags' && bag > 0 && available % (bag * 1000) === 0)
    return { unit, units: available / bag }
  if (unit === 't' && available % 1000 === 0) return { unit, units: available / 1000 }
  return { unit: 'kg', units: available }
}
