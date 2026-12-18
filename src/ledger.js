export const today = () => new Date(Date.now() + 3600000).toISOString().slice(0, 10)
export const day = (iso, n) => new Date(Date.parse(iso) + n * 86400000).toISOString().slice(0, 10)
export const sum = (rows, fn) => rows.reduce((a, b) => a + fn(b), 0)
export const types = ['Purchase', 'Sale', 'Transfer', 'Loss']
export const id = () => crypto.randomUUID()
export const num = (n) => n.toLocaleString('en-NG', { maximumFractionDigits: 3 })
// Whole naira show no decimals (₦2,501); anything else shows exactly two (₦2,501.40).
const naira = (k) =>
  (Math.abs(k) / 100).toLocaleString('en-NG', {
    minimumFractionDigits: k % 100 ? 2 : 0,
    maximumFractionDigits: k % 100 ? 2 : 0,
  })
export const money = (k) => (k < 0 ? '−' : '') + '₦' + naira(k)
export const displayDate = (d, options = { day: 'numeric', month: 'short', year: 'numeric' }) =>
  new Date(d + 'T12:00Z').toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' })
export function blank() {
  return {
    profile: { business: 'My business', name: 'Owner', phone: '', address: '' },
    warehouses: [{ id: id(), name: 'Main warehouse', address: '' }],
    products: [],
    contacts: [],
    entries: [],
  }
}
function check(ok, reason = 'Invalid ledger data.') {
  if (!ok) throw new Error(reason)
}
function str(value, max = 100, required = false) {
  check(
    typeof value === 'string' && value.length <= max && (!required || value.trim()),
    required ? 'Enter a valid name or reference.' : 'Invalid or overly long text.',
  )
}
function amount(v, min = 0, max = 1e14) {
  check(
    Number.isSafeInteger(v) && v >= min && v <= max,
    'Check quantities and prices. Use positive values within the supported range.',
  )
}
function date(v, max = today()) {
  check(
    typeof v === 'string' &&
      /^\d{4}-\d\d-\d\d$/.test(v) &&
      v >= '1900-01-01' &&
      v <= max &&
      !Number.isNaN(Date.parse(v)) &&
      day(v, 0) === v,
    'Enter a valid date up to today.',
  )
}
export function total(t) {
  const value = Number((BigInt(t.units) * BigInt(t.rate) + 500n) / 1000n)
  return value
}
export function grams(t) {
  return t.units * (t.unit === 'bags' ? t.bag : t.unit === 't' ? 1000 : 1)
}
const object = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
export function validate(db) {
  // Shape checks first, so malformed input (e.g. a foreign JSON backup) fails with a clear message
  // rather than a TypeError deep inside the loops below.
  check(object(db) && object(db.profile), 'Invalid ledger format.')
  const now = today()
  const { profile, warehouses, products, contacts, entries } = db
  for (const list of [warehouses, products, contacts, entries])
    check(Array.isArray(list) && list.every(object), 'Invalid ledger format.')
  for (const t of entries)
    check(Array.isArray(t.payments) && t.payments.every(object), 'Invalid ledger format.')
  str(profile.business, 80, true)
  str(profile.name, 80, true)
  str(profile.phone, 40)
  str(profile.address, 250)
  check(warehouses.length, 'Keep at least one warehouse.')
  const ids = new Set(),
    names = new Set()
  function unique(e) {
    str(e.id, 80, true)
    check(/^[\w-]+$/.test(e.id) && !ids.has(e.id), 'Duplicate or invalid identifier.')
    ids.add(e.id)
  }
  for (const list of [warehouses, products, contacts, entries]) {
    for (const e of list) {
      unique(e)
      if (list === entries) continue
      str(e.name, 80, true)
      const key = [
        list === warehouses ? 'warehouse' : list === products ? 'product' : e.role,
        e.name.trim().toLowerCase(),
      ].join(':')
      check(!names.has(key), 'This name is already in use.')
      names.add(key)
      if (list === products) amount(e.threshold, 0, 1e12)
      else str(e.address, 250)
      if (list === contacts) {
        check(['Supplier', 'Buyer'].includes(e.role))
        str(e.phone, 40)
      }
    }
  }
  for (const t of entries) {
    check(types.includes(t.type))
    date(t.date, now)
    str(t.note, 500)
    check(
      products.some((x) => x.id === t.product),
      'Select a product.',
    )
    check(
      warehouses.some((x) => x.id === t.warehouse),
      'Select a warehouse.',
    )
    check(['kg', 't', 'bags'].includes(t.unit))
    amount(t.units, 1, 1e12)
    if (t.unit === 'bags') {
      check(t.units % 1000 === 0, 'Enter a whole number of bags.')
      amount(t.bag, 1, 1000)
    }
    amount(grams(t), 1, 1e12)
    if (t.type === 'Transfer')
      check(
        warehouses.some((x) => x.id === t.to && x.id !== t.warehouse),
        'Select a different destination.',
      )
    if (['Purchase', 'Sale'].includes(t.type)) {
      check(
        contacts.some(
          (x) => x.id === t.contact && x.role === (t.type === 'Purchase' ? 'Supplier' : 'Buyer'),
        ),
        'Select the trading partner.',
      )
      amount(t.rate, 1)
      amount(total(t), 1)
      amount(t.fee)
      for (const p of t.payments) {
        unique(p)
        amount(p.amount, 1)
        date(p.date, now)
        check(p.date >= t.date, 'Payment cannot precede the transaction.')
      }
      amount(
        sum(t.payments, (p) => p.amount),
        0,
        total(t),
      )
    } else check(t.rate === 0 && t.fee === 0 && t.payments.length === 0 && !t.contact)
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
  for (const t of entries) {
    const qty = grams(t),
      value = total(t),
      paid = sum(t.payments, (p) => p.amount)
    const row = {
      ...t,
      qty,
      value,
      paid,
      due: value - paid,
      status: paid === value ? 'Paid' : paid ? 'Partial' : 'Unpaid',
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
            `Insufficient ${row.item.name} at ${row.location.name} on ${displayDate(t.date)} for ${row.ref}. Available: ${num((qty - left) / 1000)} kg.`,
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
  return { rows: rows.reverse(), stock, lots: remaining, catalog }
}

// The most grams a draft withdrawal (Sale, Transfer or Loss; new or an edit of an existing entry)
// can take at its date, warehouse and product while the whole ledger still validates, including
// later entries that depend on that stock. A new draft goes last among its date (entry order); an
// edit keeps its position. Returns 0 when no quantity works.
//
// Quantities in calculate() are linear in the draft quantity g: after the draft, stock at its
// warehouse is base − g and at a transfer's destination base + g; everything else is unaffected.
// So each later withdrawal of the product at the source caps g, the draft itself needs g ≤ its
// opening stock, and destination withdrawals need g above some floor. Start from an upper bound and
// let the first shortfall tell how far to come down (exactly onto that cap): a few calculate()
// runs instead of a binary search over grams.
export function maxWithdrawal(db, entry) {
  const index = db.entries.findIndex((e) => e.id === entry.id)
  const list = index < 0 ? [...db.entries, entry] : db.entries
  const at = index < 0 ? list.length - 1 : index
  // Processing position of the draft: date order, then entry order.
  const position = list.filter(
    (e, i) => e.date < entry.date || (e.date === entry.date && i < at),
  ).length
  let g = sum(db.entries, (e) =>
    e.type === 'Purchase' && e.product === entry.product ? grams(e) : 0,
  )
  for (let tries = 0; g > 0 && tries <= list.length + 1; tries++) {
    const draft = { ...entry, unit: 'kg', units: g, rate: 0, fee: 0, payments: [] }
    try {
      calculate({ ...db, entries: list.with(at, draft) })
      return g
    } catch (e) {
      // A cap from the draft itself or a later withdrawal at the source: come down onto it.
      // Anything else (a destination floor above a cap we already respect, an earlier or unrelated
      // shortfall, or a non-stock error) means no quantity works.
      const later = e.product === entry.product && e.position > position
      if (e.entry === entry.id || (later && e.warehouse === entry.warehouse)) g -= e.shortfall
      else return 0
    }
  }
  return 0
}
// Quantity fields for "use all available": keep bags or tonnes when the amount is a whole number of
// bags or kilograms, otherwise switch to kilograms (grams precision) so nothing is left behind.
export function allUnits(available, unit, bag) {
  if (unit === 'bags' && bag > 0 && available % (bag * 1000) === 0)
    return { unit, units: available / bag }
  if (unit === 't' && available % 1000 === 0) return { unit, units: available / 1000 }
  return { unit: 'kg', units: available }
}
