import React, { useState } from 'react'
import { today, sum, money, types, displayDate } from '../ledger'
import { perKg, monthly } from '../insights'
import { exportTrades, plural, perKgText } from '../Features'
import { Bars, compact } from '../charts'
import {
  Select,
  useApp,
  weight,
  Summary,
  Export,
  Filter,
  Transactions,
  NewTrade,
  matches,
} from '../ui'

// First day of the month `back` months before the month of `date`.
function monthsBack(date, back) {
  const d = new Date(date.slice(0, 7) + '-01T00:00Z')
  d.setUTCMonth(d.getUTCMonth() - back)
  return d.toISOString().slice(0, 10)
}

export function History({ page }) {
  const { rows, db } = useApp(),
    type = page === 'Transactions' ? '' : page.slice(0, -1),
    sale = type === 'Sale'
  const [filter, set] = useState({ query: '', warehouse: '', status: '', type, from: '', to: '' })
  const field = (k) => ({ value: filter[k], onChange: (e) => set({ ...filter, [k]: e.target.value }) })
  // Every filter except the dates; the 12-month strip uses this so it is not cut short.
  const matching = rows.filter(
    (r) =>
      (!filter.type || r.type === filter.type) &&
      (!filter.status ||
        (filter.status === 'Overdue' ? r.overdue : r.value && r.status === filter.status)) &&
      (!filter.warehouse || [r.warehouse, r.to].includes(filter.warehouse)) &&
      matches(filter.query, r.ref, r.item.name, r.person?.name, r.note),
  )
  const list = matching.filter(
    (r) => (!filter.from || r.date >= filter.from) && (!filter.to || r.date <= filter.to),
  )
  const value = sum(list, (r) => r.value),
    qty = sum(list, (r) => r.qty)
  const end = today()
  const months = type
    ? monthly(matching, [], monthsBack(end, 11), end).map((m) => ({
        label: displayDate(m.month + '-01', { month: 'short' }),
        value: sale ? m.sales : m.purchases,
      }))
    : []
  return (
    <>
      <div className="toolbar">
        <div>
          <h1>{page}</h1>
          <p>{plural(list.length, type ? type.toLowerCase() : 'transaction')}</p>
        </div>
        <div className="actions">
          <Export name={page} rows={exportTrades(list)} />
          {type ? (
            <NewTrade type={type} primary />
          ) : (
            <>
              <NewTrade type="Purchase" />
              <NewTrade type="Sale" />
            </>
          )}
        </div>
      </div>
      {type && (
        <Summary
          items={[
            [sale ? 'Sales revenue' : 'Purchase value', money(value)],
            ['Total quantity', weight(qty)],
            ['Average price', perKgText(perKg(value, qty))],
            [sale ? 'Buyers owe you' : 'You owe suppliers', money(sum(list, (r) => r.due))],
            [
              sale ? 'Gross profit' : 'Transport',
              money(sum(list, (r) => (sale ? r.profit : r.fee))),
            ],
          ]}
        />
      )}
      {type && months.some((m) => m.value) && (
        <article className="card strip">
          <h2>{sale ? 'Sales' : 'Purchases'} by month, last 12 months</h2>
          <Bars
            data={months}
            format={compact}
            labels={[sale ? 'Sales' : 'Purchases']}
            label={(sale ? 'Sales' : 'Purchases') + ' value by month, last 12 months'}
            height={120}
          />
        </article>
      )}
      <article className="card">
        <div className="filters">
          <Filter
            value={filter.query}
            onChange={(query) => set({ ...filter, query })}
            placeholder="Search transactions…"
          />
          {!type && (
            <Select aria-label="Type" {...field('type')} placeholder="All types" options={types} />
          )}
          <Select
            aria-label="Payment status"
            {...field('status')}
            placeholder="All statuses"
            options={['Paid', 'Partial', 'Unpaid', 'Overdue']}
          />
          <Select
            aria-label="Warehouse"
            {...field('warehouse')}
            placeholder="All warehouses"
            options={db.warehouses}
          />
          <input
            aria-label="Start date"
            type="date"
            {...field('from')}
            min="1900-01-01"
            max={filter.to || today()}
          /> to{' '}
          <input
            aria-label="End date"
            type="date"
            {...field('to')}
            min={filter.from || '1900-01-01'}
            max={today()}
          />
        </div>
        <Transactions key={JSON.stringify(filter)} rows={list} />
      </article>
    </>
  )
}
