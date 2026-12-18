import { today, blank, id, total, day } from '../src/ledger.js'
export function demo() {
  const db = blank()
  db.profile = { business: 'Greenfield Agro', name: 'Chidi Okafor', phone: '', address: 'Kano, Nigeria' }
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
    phone: '',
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
    if (m < 12 || i !== 1)
      t.payments.push({ id: id(), amount: Math.round(total(t) * (m === 12 && i === 2 ? 0.6 : 1)), date })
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
  const trades = db.entries
  db.entries = []
  stocked.forEach((kg, i) => {
    trade(i, true, kg - 500, month(-13), 0)
    trade(i, true, 500, month(-13), 0, 1)
  })
  db.entries.push(...trades)
  return db
}
