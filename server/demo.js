import { today, blank, id, total, day, normalize } from '../src/ledger.js'
// Fictional sample data: a year of trading for a grain merchant in the north, regenerated relative
// to today so every screen has content. Final stock is fixed: 24,850 kg in total, Maize 9,000 kg.
//
// The story: prices dip at harvest (September to December) and rise through the lean season (May to
// August), and the merchant sells at a steady markup. Stock is reordered weekly to cover the
// next few weeks of sales, so batches are rarely older than two months; Sesame is the slow mover,
// with one batch about 120 days old. Trades use fixed days of the month, so this month can be
// compared fairly with the same days of last month. Buyers and suppliers have payment terms with
// due dates: Olaide Stores pays late, Sunrise Feeds is close to its credit limit and Golden Mills
// is just over its limit. A Kaduna lot supplies a transfer to Kano and a loss; a fumigation at Kano
// finds weevils in the beans. Expenses run every month.
export function demo() {
  const db = blank()
  db.profile = {
    business: 'Greenfield Agro',
    name: 'Chidi Okafor',
    phone: '0803 555 0142',
    address: 'Kano, Nigeria',
    bank: 'Zenith Bank · Greenfield Agro Ltd · 1012345678',
  }
  db.warehouses = [
    { id: id(), name: 'Kano Central', address: 'Dawanau Market Road, Kano' },
    { id: id(), name: 'Kaduna Depot', address: 'Kawo, Kaduna' },
    { id: id(), name: 'Zaria Store', address: 'Sabon Gari, Zaria' },
  ]
  const KANO = 0,
    KADUNA = 1,
    ZARIA = 2
  // name, threshold kg, default unit, bag kg, base buying price ₦/kg, monthly sales kg, store, final kg
  const catalog = [
    ['Maize', 3000, 'bags', 100, 520, 9000, KANO, 9000],
    ['Rice', 2000, 'bags', 50, 1150, 5000, KANO, 5000],
    ['Soybeans', 1500, 't', 50, 760, 3800, KANO, 3800],
    ['Sorghum', 1000, 'kg', 50, 540, 2600, KANO, 2600],
    ['Groundnuts', 2000, 'bags', 75, 950, 1700, KANO, 1700],
    ['Beans', 500, 'bags', 100, 1200, 1150, KANO, 1150],
    ['Millet', 400, 'kg', 50, 580, 1000, ZARIA, 1000],
    ['Sesame', 400, 'bags', 50, 1650, 250, ZARIA, 600],
  ]
  const SLOW = 7 // Sesame: one batch left from about 120 days ago
  db.products = catalog.map(([name, threshold, unit, bag]) => ({
    id: id(),
    name,
    threshold: threshold * 1000,
    unit,
    bag,
  }))
  // name, role, terms (days), address
  const people = [
    ['Musa Ibrahim', 'Supplier', 0, 'Kaduna'],
    ['Amina Bello', 'Supplier', 7, 'Kano'],
    ['Emeka Nwosu', 'Supplier', 14, 'Enugu'],
    ['Fatima Yusuf', 'Supplier', 0, 'Jos'],
    ['Ibrahim Sani', 'Supplier', 0, 'Katsina'],
    ['Grace Abiola', 'Supplier', 7, 'Ibadan'],
    ['Hauwa Danjuma', 'Supplier', 14, 'Zaria'],
    ['Golden Mills Ltd', 'Buyer', 30, 'Lagos'],
    ['Arewa Foods', 'Buyer', 0, 'Abuja'],
    ['Sunrise Feeds', 'Buyer', 30, 'Kano'],
    ['Lagos Grain Co.', 'Buyer', 14, 'Lagos'],
    ['Olaide Stores', 'Buyer', 14, 'Ibadan'],
    ['Niger Harvest', 'Buyer', 0, 'Minna'],
    ['Zaria Poultry Farms', 'Buyer', 7, 'Zaria'],
  ]
  db.contacts = people.map(([name, role, terms, address], i) => ({
    name,
    id: id(),
    role,
    phone: i % 3 === 2 ? '' : '0803 555 0' + String(150 + i * 7),
    address,
    terms,
    limit: 0,
  }))
  const suppliers = db.contacts.filter((c) => c.role === 'Supplier'),
    buyers = db.contacts.filter((c) => c.role === 'Buyer'),
    named = (name) => db.contacts.find((c) => c.name === name)
  const end = today(),
    month = (n) => {
      const d = new Date(end.slice(0, 7) + '-01')
      d.setUTCMonth(d.getUTCMonth() + n)
      return d.toISOString().slice(0, 10)
    },
    latest = (date) => (date > end ? end : date),
    calendar = (date) => Number(date.slice(5, 7)) - 1
  // By calendar month (0 = January): buying price relative to the base, and sales volume.
  const price = [1, 1.02, 1.05, 1.08, 1.11, 1.14, 1.15, 1.12, 1.06, 1, 0.97, 0.98],
    selling = [0.95, 0.95, 1, 1.05, 1.15, 1.2, 1.2, 1.1, 1, 0.95, 0.95, 0.95],
    harvest = (cal) => cal >= 8 && cal <= 11
  const round = (kg) => Math.max(50, Math.round(kg / 50) * 50)
  const rows = [] // { t, i, kg }
  // Quantities in kg; the product's usual unit only changes how the trade is written down.
  function trade(i, buy, kg, date, contact, warehouse, ratePerKg) {
    const [, , unit, bag] = catalog[i]
    const t = {
      id: id(),
      type: buy ? 'Purchase' : 'Sale',
      date,
      warehouse: db.warehouses[warehouse].id,
      product: db.products[i].id,
      contact: contact.id,
      to: '',
      unit: 'kg',
      units: kg * 1000,
      rate: Math.round(ratePerKg * 100),
      fee: Math.floor(kg / 100) * 70000,
      payments: [],
      note: '',
      dueDate: contact.terms ? day(date, contact.terms) : '',
    }
    // Bags when the quantity is whole bags; tonnes for the larger soybean lots.
    if (unit === 'bags' && kg % bag === 0)
      Object.assign(t, { unit, bag, units: (kg / bag) * 1000, rate: Math.round(ratePerKg * bag * 100) })
    else if (unit === 't' && kg >= 1000)
      Object.assign(t, { unit, units: kg, rate: Math.round(ratePerKg * 1000 * 100) })
    rows.push({ t, i, kg })
    return t
  }
  function move(type, i, kg, date, from, note) {
    const t = {
      id: id(),
      type,
      date,
      contact: '',
      product: db.products[i].id,
      warehouse: db.warehouses[from].id,
      to: type === 'Transfer' ? db.warehouses[KANO].id : '',
      unit: 'kg',
      units: kg * 1000,
      rate: 0,
      fee: 0,
      payments: [],
      note,
      dueDate: '',
    }
    rows.push({ t, i, kg })
    return t
  }
  const buyPrice = (i, date) => catalog[i][4] * price[calendar(date)]
  const sellPrice = (i, date) => buyPrice(i, date) * (1.2 + (i % 3) * 0.03)

  // A Kaduna lot of each of two products, bought, partly lost or sold, and moved on to Kano.
  const kaduna = [
    [0, 'Purchase', 400, -50],
    [0, 'Loss', 50, -36, 'Moisture damage found during inspection'],
    [0, 'Transfer', 350, -30, 'Restocking Kano for the feed mill orders'],
    [3, 'Purchase', 600, -62],
    [3, 'Transfer', 300, -45, 'Moving the Kaduna lot to Kano'],
    [3, 'Sale', 300, -40],
  ]
  // Stock arriving at or leaving the home store outside the regular schedule, by product.
  const extra = new Map()
  const note = (i, date, kg) => extra.set(i, [...(extra.get(i) || []), [date, kg]])
  for (const [i, type, kg, offset, text] of kaduna) {
    const date = day(end, offset)
    if (type === 'Purchase') trade(i, true, kg, date, suppliers[i % suppliers.length], KADUNA, buyPrice(i, date) * 0.98)
    else if (type === 'Sale') trade(i, false, kg, date, named('Arewa Foods'), KADUNA, sellPrice(i, date))
    else move(type, i, kg, date, KADUNA, text)
    if (type === 'Transfer') note(i, date, kg)
  }
  const beansLoss = day(end, -75)
  move('Loss', 5, 120, beansLoss, KANO, 'Weevil damage found during fumigation')
  note(5, beansLoss, -120)

  // The regular year at each product's home store, on fixed days of the month: sales and restocking
  // once a week each. Each restock tops stock up to the usual holding plus the sales expected before
  // the next restock, so batches are a few weeks old; the last one lands exactly on the final stock.
  let slot = 0
  const openings = []
  catalog.forEach(([, , , , , volume, store, final], i) => {
    // Sales planned for the next weeks are generated too (and never recorded), so the last restocks
    // are sized as on any other day.
    const events = [],
      planned = []
    for (let m = -11; m <= 1; m++) {
      const start = month(m)
      const o = i % 4 // every day is a real date in every month, February included
      for (const [n, d] of [1 + o, 8 + o, 15 + o, 22 + o].entries()) {
        const date = day(start, d - 1)
        const sale = round((volume * selling[calendar(date)]) / 4)
        if (date <= end) events.push({ date, sale, n })
        else planned.push({ date, sale })
      }
      for (const d of [4 + o, 11 + o, 18 + o, 25 + o]) {
        const date = day(start, d - 1)
        if (date <= end && !(i === SLOW && date > day(end, -120))) events.push({ date, buy: true })
      }
    }
    if (i === SLOW) events.push({ date: day(end, -120), buy: true })
    for (const [date, kg] of extra.get(i) || []) events.push({ date, move: kg })
    // Same day: restock first, then other movements, then sales.
    const rank = (e) => (e.buy ? 0 : e.move ? 1 : 2)
    events.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : rank(a) - rank(b)))
    const lastBuy = events.filter((e) => e.buy).at(-1)
    const salesFrom = (k, days) =>
      [...events.slice(k), ...planned].reduce(
        (a, e) => a + (e.sale && (!days || e.date < day(events[k].date, days)) ? e.sale : 0),
        0,
      )
    // Opening stock a month before the first trading month, enough for the first weeks.
    // The stock kept back between restocks: about the final figure less one sale, so the year's
    // pattern runs smoothly into today's closing stock.
    const usual = (date) => final - round((volume * selling[calendar(date)]) / 4)
    let level = round(usual(events[0].date) + salesFrom(0, 9))
    const opening = [i, level, store]
    // Plan the restocks, then spread the difference over the last three so today's stock lands
    // exactly on the final figure
    // (only Sesame's single late batch is sized to land on it directly).
    events.forEach((e, k) => {
      if (e.sale) level -= e.sale
      else if (e.move) level += e.move
      else {
        e.kg =
          i === SLOW && e === lastBuy
            ? final + sum(events.slice(k), (x) => (x.sale || 0) - (x.move || 0)) - level
            : Math.round((usual(e.date) + salesFrom(k, 9) - level) / 50) * 50
        e.kg = Math.max(0, e.kg)
        level += e.kg
      }
    })
    const restocks = events.filter((e) => e.buy && e.kg > 0)
    let excess = level - final
    for (let n = Math.min(3, restocks.length); excess && n > 0; n--) {
      const e = restocks[restocks.length - n],
        cut = Math.min(e.kg, n === 1 ? excess : Math.round(excess / n / 50) * 50)
      e.kg -= cut
      excess -= cut
    }
    events.forEach((e) => {
      if (e.sale) {
        const who = buyers[(i * 3 + e.n + Number(e.date.slice(5, 7))) % buyers.length]
        trade(i, false, e.sale, e.date, who, store, sellPrice(i, e.date) * (e.n === 1 ? 1.02 : 1))
      } else if (e.kg > 0)
        trade(i, true, e.kg, e.date, suppliers[slot++ % suppliers.length], store, buyPrice(i, e.date))
    })
    // Rare: stock still above the final figure after trimming; a cash buyer takes the rest today.
    if (excess > 0) trade(i, false, excess, end, named('Niger Harvest'), store, sellPrice(i, end))
    openings.push(opening)
  })
  function sum(list, fn) {
    return list.reduce((a, x) => a + fn(x), 0)
  }
  // Opening purchases first, then everything else in date order (entry order breaks same-day ties).
  const opened = openings.map(([i, kg, store]) =>
    trade(i, true, kg, month(-12), suppliers[i % suppliers.length], store, catalog[i][4] * 0.97),
  )
  const year = rows
    .filter((x) => !opened.includes(x.t))
    .map((x, k) => [x, k])
    .sort(([a, j], [b, k]) => (a.t.date < b.t.date ? -1 : a.t.date > b.t.date ? 1 : order(a.t) - order(b.t) || j - k))
    .map(([x]) => x.t)
  function order(t) {
    return t.type === 'Purchase' ? 0 : t.type === 'Transfer' ? 1 : t.type === 'Loss' ? 2 : 3
  }
  db.entries = [...opened, ...year]

  // Payments. Cash contacts pay on the day; others pay a little before the due date once it has
  // passed. Olaide Stores pays weeks late and still owes on recent sales. Two suppliers are owed
  // part of older purchases, so ageing of debts and overdue lists have content.
  const late = named('Olaide Stores')
  const pay = (t, amount, date) => {
    if (amount > 0 && date <= end) t.payments.push({ id: id(), amount, date })
  }
  const owing = new Map([
    [named('Emeka Nwosu').id, 0.5],
    [named('Hauwa Danjuma').id, 0.6],
  ])
  db.entries.forEach((t) => {
    if (t.type !== 'Purchase' && t.type !== 'Sale') return
    const value = total(t),
      contact = db.contacts.find((c) => c.id === t.contact),
      age = (Date.parse(end) - Date.parse(t.date)) / 86400000
    if (opened.includes(t)) return pay(t, value, t.date)
    if (contact === late) {
      if (age > 95) pay(t, value, latest(day(t.date, 45)))
      else if (age > 20) pay(t, Math.round(value * 0.3), day(t.date, 20))
      return
    }
    if (!contact.terms) return pay(t, value, t.date)
    if (owing.has(contact.id) && age > 40 && age < 110)
      return pay(t, Math.round(value * owing.get(contact.id)), day(t.date, contact.terms))
    pay(t, value, day(t.date, Math.max(0, contact.terms - 2)))
  })
  // Credit limits: Sunrise Feeds has used about 92% of its limit, Golden Mills is just over its own.
  const owes = (c) =>
    db.entries
      .filter((t) => t.contact === c.id)
      .reduce((a, t) => a + total(t) - t.payments.reduce((s, p) => s + p.amount, 0), 0)
  const step = 5000000 // ₦50,000
  const sunrise = named('Sunrise Feeds'),
    golden = named('Golden Mills Ltd')
  sunrise.limit = Math.max(step, Math.ceil(owes(sunrise) / 0.92 / step) * step)
  golden.limit = Math.max(step, Math.floor(owes(golden) / 1.04 / step) * step)

  // Operating expenses on fixed days of each month, up to today.
  for (let m = -11; m <= 0; m++) {
    const start = month(m),
      cal = calendar(start)
    const volume = rows
      .filter((x) => x.t.date.slice(0, 7) === start.slice(0, 7) && x.t.type !== 'Transfer')
      .reduce((a, x) => a + x.kg, 0)
    const spend = (category, naira, d, text = '') => {
      const date = day(start, d - 1)
      if (date <= end && naira > 0)
        db.expenses.push({ id: id(), date, category, amount: Math.round(naira) * 100, note: text })
    }
    spend('Rent and storage', 250000, 1, 'Kano Central warehouse rent')
    spend('Rent and storage', 80000, 2, 'Zaria Store rent')
    spend('Phone and data', 12000, 3)
    spend('Levies and market fees', 15000 + (cal % 3) * 2500, 8, 'Dawanau market levy')
    spend('Fuel and vehicle', 60000 + (((m + 12) * 37) % 6) * 10000, 12, 'Diesel for the pickup')
    spend('Labour and loading', Math.round(volume * 2.5), 15, 'Loaders and offloading')
    spend('Wages', 180000, 26, 'Store keepers (3)')
    if (harvest(cal)) spend('Packaging and bags', 85000, 10, 'Empty sacks for the harvest')
    if ((m + 12) % 3 === 0) spend('Fumigation and treatment', 45000, 20, 'Quarterly fumigation')
    if (m === -5) spend('Other', 35000, 18, 'Scale calibration')
  }
  db.expenses.push({
    id: id(),
    date: beansLoss,
    category: 'Fumigation and treatment',
    amount: 2500000,
    note: 'Emergency fumigation after weevils found in beans',
  })
  return normalize(db)
}
