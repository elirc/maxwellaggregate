import React, { useState } from 'react'
import {
  Plus,
  ArrowRightLeft,
  PackageMinus,
  Pencil,
  ChevronRight,
  ArrowRight,
  Warehouse,
  Download,
  Upload,
  Printer,
  FileText,
  HandCoins,
  Trash2,
} from 'lucide-react'
import { today, id, displayDate, sum, money, types, validate, day } from '../ledger'
import { references } from '../insights'
import { Aging, PriceTable, ProductPrices, VersionHistory } from '../Features'
import { Outstanding, Movements, exportTrades, plural } from '../Features'
import {
  Modal,
  Submit,
  Select,
  useApp,
  weight,
  Summary,
  Status,
  Export,
  Filter,
  Transactions,
  NewTrade,
  matches,
  Empty,
  download,
} from '../ui'

export function History({ page }) {
  const { rows, db } = useApp(),
    type = page === 'Transactions' ? '' : page.slice(0, -1)
  const [filter, set] = useState({ query: '', warehouse: '', status: '', type, from: '', to: '' })
  const field = (k) => ({ value: filter[k], onChange: (e) => set({ ...filter, [k]: e.target.value }) })
  const list = rows.filter(
    (r) =>
      (!filter.type || r.type === filter.type) &&
      (!filter.status || (r.value && r.status === filter.status)) &&
      (!filter.warehouse || [r.warehouse, r.to].includes(filter.warehouse)) &&
      (!filter.from || r.date >= filter.from) &&
      (!filter.to || r.date <= filter.to) &&
      matches(filter.query, r.ref, r.item.name, r.person?.name, r.note),
  )
  return (
    <>
      <div className="toolbar">
        <div>
          <h1>{page}</h1>
          <p>{plural(list.length, 'transaction')}</p>
        </div>
        <div className="actions">
          <Export name={page} rows={exportTrades(list)} />
          {type ? (
            <NewTrade type={type} />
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
            [type === 'Sale' ? 'Sales revenue' : 'Purchase value', money(sum(list, (r) => r.value))],
            ['Total quantity', weight(sum(list, (r) => r.qty))],
            [type === 'Sale' ? 'To collect' : 'To pay', money(sum(list, (r) => r.due))],
            [
              type === 'Sale' ? 'Gross profit' : 'Transport',
              money(sum(list, (r) => (type === 'Sale' ? r.profit : r.fee))),
            ],
          ]}
        />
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
            options={['Paid', 'Partial', 'Unpaid']}
          />
          <Select
            aria-label="Warehouse"
            {...field('warehouse')}
            placeholder="All warehouses"
            options={db.warehouses}
          />
          <input aria-label="Start date" type="date" {...field('from')} max={filter.to || today()} /> to{' '}
          <input aria-label="End date" type="date" {...field('to')} min={filter.from} max={today()} />
        </div>
        <Transactions key={JSON.stringify(filter)} rows={list} />
      </article>
    </>
  )
}
