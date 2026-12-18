import { today, blank, id, total, day } from '../src/ledger.js'
// Fictional sample data, regenerated relative to today. Final stock is fixed (24,850 kg in total):
// opening purchases 13 months back absorb every later movement.
export function demo() {
  const db = blank()
  db.profile = {
    business: 'Greenfield Agro',
    name: 'Chidi Okafor',
    phone: '0803 555 0142',
    address: 'Kano, Nigeria',
  }
  db.warehouses = [
    { id: id(), name: 'Kano Central', address: 'Kano' },
    { id: id(), name: 'Kaduna Depot', address: 'Kaduna' },
  ]
  db.products = ['Maize', 'Rice', 'Soybeans', 'Sorghum', 'Groundnuts'].map((name, i) => ({
    name,
    id: id(),
    threshold: (i === 4 ? 2500 : 1000) * 1000,
  }))
  db.contacts = [
    'Musa Ibrahim',
    'Amina Bello',
    'Emeka Nwosu',
    'Fatima Yusuf',
    'Ibrahim Sani',
    'Grace Abiola',
    'Golden Mills Ltd',
    'Arewa Foods',
    'Sunrise Feeds',
    'Lagos Grain Co.',
    'Olaide Stores',
    'Niger Harvest',
  ].map((name, i) => ({
    name,
    id: id(),
    role: i < 6 ? 'Supplier' : 'Buyer',
    phone: i % 3 === 2 ? '' : '0803 555 0' + String(150 + i * 7),
    address: [
      'Kaduna',
      'Kano',
      'Enugu',
      'Jos',
      'Katsina',
      'Ibadan',
      'Lagos',
      'Abuja',
      'Kano',
      'Lagos',
      'Ibadan',
      'Minna',
    ][i],
  }))
  const end = today(),
    month = (n) => {
      const d = new Date(end.slice(0, 7) + '-01')
      d.setUTCMonth(d.getUTCMonth() + n)
      return d.toISOString().slice(0, 10)
    }
  const stocked = [9000, 6250, 4800, 3100, 1700]
  // Share of each trade paid on the trade date. Most are settled; a few older balances stay open
  // so receivables and payables show a spread of ages.
  const owing = { S8_4: 0.7, S9_0: 0, S11_3: 0.5, P9_2: 0.75, P10_1: 0.5, P11_0: 0.4 }
  function share(buy, m, i) {
    if (m === 12) return i === 1 ? 0 : i === 2 ? 0.6 : 1
    return owing[(buy ? 'P' : 'S') + m + '_' + i] ?? 1
  }
  function trade(i, buy, kg, date, m, warehouse = 0) {
    const rate = [480, 960, 720, 510, 880][i] + (buy ? 0 : [200, 320, 250, 200, 310][i])
    const t = {
      id: id(),
      type: buy ? 'Purchase' : 'Sale',
      date,
      warehouse: db.warehouses[warehouse].id,
      product: db.products[i].id,
      contact: db.contacts[((i + m) % 6) + (buy ? 0 : 6)].id,
      unit: 'kg',
      units: kg * 1000,
      rate: rate * 100,
      fee: Math.floor(kg / 100) * 70000,
      payments: [],
      note: '',
    }
    const paid = Math.round(total(t) * share(buy, m, i))
    if (paid) t.payments.push({ id: id(), amount: paid, date })
    db.entries.push(t)
    stocked[i] -= buy ? kg : -kg
  }
  for (let m = 1; m <= 12; m++) {
    const start = month(m - 12),
      days = m === 12 ? Number(end.slice(-2)) : Number(day(month(m - 11), -1).slice(-2))
    const buys = [2850, 4100, 3850, 5400, 6100, 4650, 5650, 6950, 5100, 5350, 6700, 7900]
    const sales = [3800, 5600, 4600, 6400, 5750, 6950, 7600, 6300, 7300, 8900, 7400, 8800]
    for (let j = 0; j < 10; j++) {
      const buy = j % 2 === 0,
        i = [3, 4, 2, 1, 0][Math.floor(j / 2)]
      const qty = Math.round(((buy ? buys : sales)[m - 1] * [0.32, 0.25, 0.2, 0.13, 0.1][i]) / 50) * 50
      trade(i, buy, qty, day(start, Math.floor((j * (days - 1)) / 9)), m)
    }
  }
  // Stock movements drawn from the Kaduna opening batches (500 kg per product, otherwise untouched).
  function move(type, i, kg, date, note) {
    db.entries.push({
      id: id(),
      type,
      date,
      contact: '',
      product: db.products[i].id,
      warehouse: db.warehouses[1].id,
      to: type === 'Transfer' ? db.warehouses[0].id : '',
      unit: 'kg',
      units: kg * 1000,
      rate: 0,
      fee: 0,
      payments: [],
      note,
    })
    if (type === 'Loss') stocked[i] += kg
  }
  move('Transfer', 3, 300, day(month(-2), 9), 'Restocking Kano for the feed mill orders')
  move('Loss', 0, 50, day(month(-1), 4), 'Moisture damage found during inspection')
  const trades = db.entries
  db.entries = []
  stocked.forEach((kg, i) => {
    trade(i, true, kg - 500, month(-13), 0)
    trade(i, true, 500, month(-13), 0, 1)
  })
  db.entries.push(...trades)
  return db
}
