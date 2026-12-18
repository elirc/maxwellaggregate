import { today, blank, id, total, day, normalize } from '../src/ledger.js'
// Fictional sample data: one trading year for a grain merchant in the north, regenerated relative to
// today so every screen has content. Final stock is fixed (24,850 kg in total; Maize 9,000 kg):
// opening purchases 13 months back absorb every later movement.
//
// The year follows the Nigerian crop calendar: heavy buying at harvest (September to December) at
// low prices, selling through the lean season (May to August) when prices rise. Some trades are in
// bags or tonnes, buyers and suppliers have payment terms with due dates, one buyer (Olaide Stores)
// pays late, one (Sunrise Feeds) is close to its credit limit, and expenses run every month.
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
  // name, threshold kg, default unit, bag kg, base buying price ₦/kg, monthly volume kg, home store
  const catalog = [
    ['Maize', 1000, 'bags', 100, 520, 3000, 0],
    ['Rice', 1000, 'bags', 50, 1150, 1800, 0],
    ['Soybeans', 1000, 't', 50, 760, 1500, 0],
    ['Sorghum', 1000, 'kg', 50, 540, 1100, 0],
    ['Groundnuts', 2500, 'bags', 75, 950, 700, 0],
    ['Beans', 800, 'bags', 100, 1200, 600, 0],
    ['Millet', 600, 'kg', 50, 580, 500, 2],
    ['Sesame', 400, 'bags', 50, 1650, 300, 2],
  ]
  const target = [9000, 5000, 3800, 2600, 1700, 1150, 1000, 600]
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
    latest = (date) => (date > end ? end : date)
  // Price and volume by calendar month (0 = January): cheap and plentiful at harvest, dear in the lean
  // season. Sales lean the other way.
  const price = [1.05, 1.08, 1.12, 1.18, 1.24, 1.3, 1.32, 1.25, 1.08, 0.92, 0.88, 0.95],
    buying = [0.6, 0.5, 0.4, 0.4, 0.3, 0.3, 0.3, 0.4, 1, 1.2, 1.2, 0.9],
    selling = [0.9, 0.9, 1, 1.1, 1.3, 1.4, 1.4, 1.2, 0.95, 0.9, 0.9, 0.9]
  const round = (kg, step) => Math.max(step, Math.round(kg / step) * step)
  const trades = []
  const movements = []
  // Quantities in kg; unit choice only changes how the trade is written down.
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
    if (unit === 'bags' && kg % bag === 0) Object.assign(t, { unit, bag, units: (kg / bag) * 1000, rate: Math.round(ratePerKg * bag * 100) })
    else if (unit === 't' && kg >= 1000) Object.assign(t, { unit, units: kg, rate: Math.round(ratePerKg * 1000 * 100) })
    trades.push({ t, i, warehouse, kg, buy })
    return t
  }
  for (let m = 1; m <= 12; m++) {
    const start = month(m - 12),
      calendar = Number(start.slice(5, 7)) - 1,
      days = m === 12 ? Number(end.slice(-2)) : Number(day(month(m - 11), -1).slice(-2)),
      on = (k) => day(start, Math.min(days - 1, Math.floor(k * (days - 1))))
    catalog.forEach(([, , , , base, volume, home], i) => {
      const buyPrice = base * price[calendar],
        sellPrice = buyPrice * (1.17 + (i % 3) * 0.04)
      const bought = round(volume * buying[calendar], 50),
        sold = round(volume * selling[calendar], 50)
      const supplier = suppliers[(i + m) % suppliers.length],
        a = buyers[(i + m) % buyers.length],
        b = buyers[(i + m + 3) % buyers.length]
      const home2 = home === 2 ? 2 : 0
      // Harvest months bring a second, larger purchase lot.
      trade(i, true, bought, on(0.05 + (i % 4) * 0.05), supplier, home2, buyPrice)
      if (buying[calendar] >= 1.2)
        trade(i, true, round(bought * 0.4, 50), on(0.5), suppliers[(i + m + 2) % suppliers.length], home2, buyPrice * 0.97)
      trade(i, false, round(sold * 0.55, 50), on(0.3 + (i % 3) * 0.1), a, home2, sellPrice)
      trade(i, false, round(sold * 0.45, 50), on(0.75 + (i % 2) * 0.2), b, home2, sellPrice * 1.02)
    })
  }
  // Stock movements: the Kaduna opening batches (500 kg each of the first five products) supply a
  // transfer and a loss; a fumigation at Kano finds weevil damage in the beans.
  function move(type, i, kg, date, from, note) {
    movements.push({
      t: {
        id: id(),
        type,
        date,
        contact: '',
        product: db.products[i].id,
        warehouse: db.warehouses[from].id,
        to: type === 'Transfer' ? db.warehouses[0].id : '',
        unit: 'kg',
        units: kg * 1000,
        rate: 0,
        fee: 0,
        payments: [],
        note,
        dueDate: '',
      },
      i,
      warehouse: from,
      kg,
    })
  }
  move('Transfer', 3, 300, day(month(-2), 9), 1, 'Restocking Kano for the feed mill orders')
  move('Loss', 0, 50, day(month(-1), 4), 1, 'Moisture damage found during inspection')
  move('Loss', 5, 120, day(month(-3), 12), 0, 'Weevil damage found during fumigation')

  // Opening stock 13 months back: enough at each home store that stock never goes negative, and
  // exactly the target in the end. Where the year bought more than it sold, a clearing sale today
  // makes up the difference.
  const order = [...trades, ...movements].sort((x, y) => (x.t.date < y.t.date ? -1 : x.t.date > y.t.date ? 1 : 0))
  const openings = []
  catalog.forEach(([, , , , base, , home], i) => {
    const store = home === 2 ? 2 : 0
    let level = 0,
      low = 0,
      net = 0
    for (const x of order) {
      if (x.i !== i) continue
      const sign = x.t.type === 'Purchase' ? 1 : -1
      if (x.t.type !== 'Transfer') net += sign * x.kg // transfers keep the total
      if (x.warehouse === store) {
        level += sign * x.kg
        low = Math.min(low, level)
      } else if (x.t.type === 'Transfer') level += x.kg // into Kano
    }
    const kaduna = i < 5 ? 500 : 0
    let opening = target[i] - kaduna - net
    if (opening < 200 - low) {
      const extra = 200 - low - opening
      trade(i, false, extra, end, named('Niger Harvest'), store, base * price[Number(end.slice(5, 7)) - 1] * 1.2)
      opening += extra
    }
    openings.push([i, opening, store], ...(kaduna ? [[i, kaduna, 1]] : []))
  })
  const opening = openings.map(([i, kg, store]) =>
    trade(i, true, kg, month(-13), suppliers[i % suppliers.length], store, catalog[i][4] * 0.95),
  )
  // Openings first, then the year in the order it was generated (entry order breaks same-day ties).
  const year = trades.filter((x) => !opening.includes(x.t))
  db.entries = [...opening, ...year.map((x) => x.t), ...movements.map((x) => x.t)]

  // Payments. Cash contacts pay on the day; others pay a little before the due date once it has
  // passed. Olaide Stores pays weeks late and still owes on recent sales. A few balances stay open
  // so ageing of debts and overdue lists have content.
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
    if (t.date === month(-13)) return pay(t, value, t.date)
    if (contact === late) {
      if (age > 95) pay(t, value, latest(day(t.date, 45)))
      else if (age > 20) pay(t, Math.round(value * 0.3), day(t.date, 20))
      return
    }
    if (!contact.terms) return pay(t, value, t.date)
    // Two suppliers carry part of a balance from 40 to 110 days ago.
    if (owing.has(contact.id) && age > 40 && age < 110)
      return pay(t, Math.round(value * owing.get(contact.id)), day(t.date, contact.terms))
    pay(t, value, day(t.date, Math.max(0, contact.terms - 2)))
  })
  // Sunrise Feeds runs close to its credit limit (about 92% used).
  const sunrise = named('Sunrise Feeds')
  const owed = db.entries
    .filter((t) => t.contact === sunrise.id)
    .reduce((a, t) => a + total(t) - t.payments.reduce((s, p) => s + p.amount, 0), 0)
  sunrise.limit = Math.max(50000000, Math.ceil(owed / 0.92 / 5000000) * 5000000)

  // Operating expenses every month.
  for (let m = 1; m <= 12; m++) {
    const start = month(m - 12),
      calendar = Number(start.slice(5, 7)) - 1,
      days = m === 12 ? Number(end.slice(-2)) : Number(day(month(m - 11), -1).slice(-2)),
      on = (d) => day(start, Math.min(days - 1, d - 1))
    const volume = trades
      .filter((x) => x.t.date.slice(0, 7) === start.slice(0, 7))
      .reduce((a, x) => a + x.kg, 0)
    const spend = (category, naira, d, note = '') =>
      db.expenses.push({ id: id(), date: on(d), category, amount: Math.round(naira) * 100, note })
    spend('Rent and storage', 250000, 1, 'Kano Central warehouse rent')
    spend('Rent and storage', 80000, 1, 'Zaria Store rent')
    if (volume) spend('Labour and loading', Math.round(volume * 2.5), 15, 'Loaders and offloading')
    spend('Levies and market fees', 15000 + (calendar % 3) * 2500, 8, 'Dawanau market levy')
    spend('Fuel and vehicle', 60000 + ((m * 37) % 6) * 10000, 12, 'Diesel for the pickup')
    spend('Phone and data', 12000, 3)
    spend('Wages', 180000, 26, 'Store keepers (3)')
    if (buying[calendar] >= 1) spend('Packaging and bags', 85000, 10, 'Empty sacks for the harvest')
    if (m % 3 === 0) spend('Fumigation and treatment', 45000, 20, 'Quarterly fumigation')
    if (m === 7) spend('Other', 35000, 18, 'Scale calibration')
  }
  db.expenses.push({
    id: id(),
    date: day(month(-3), 12),
    category: 'Fumigation and treatment',
    amount: 2500000,
    note: 'Emergency fumigation after weevils found in beans',
  })
  return normalize(db)
}
