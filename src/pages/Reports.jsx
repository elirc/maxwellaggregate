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

function period(name) {
  const now = today(),
    month = now.slice(0, 7) + '-01',
    end = day(month, -1)
  return {
    'This month': [month, now],
    'Last month': [end.slice(0, 7) + '-01', end],
    'Last 90 days': [day(now, -89), now],
    'This year': [now.slice(0, 4) + '-01-01', now],
    'All time': ['', now],
  }[name]
}
export function Reports() {
  const { db, rows } = useApp()
  const [[from, to], setRange] = useState(() => period('This month'))
  const setFrom = (v) => setRange([v, to]),
    setTo = (v) => setRange([from, v])
  const preset = ['This month', 'Last month', 'Last 90 days', 'This year', 'All time'].find(
    (k) => period(k).join() === [from, to].join(),
  )
  const invalid = from && to && from > to
  const list = invalid ? [] : rows.filter((r) => r.date >= from && r.date <= to)
  function stats(records) {
    const amount = (type, k) => sum(records, (r) => (r.type === type ? r[k] : 0))
    return [
      amount('Purchase', 'value'),
      amount('Sale', 'value'),
      amount('Sale', 'profit'),
      amount('Loss', 'cost'),
      amount('Sale', 'due'),
      amount('Purchase', 'due'),
    ]
  }
  const headings = ['Purchases', 'Sales', 'Gross profit', 'Loss at cost', 'To collect', 'To pay']
  const totals = stats(list)
  return (
    <>
      <div className="toolbar">
        <div>
          <h1>Trading report</h1>
          <p>
            {from ? displayDate(from) : 'First record'} – {displayDate(to)}
          </p>
        </div>
        <div className="actions">
          <Export rows={exportTrades(list)} name="report" />
          <button className="btn primary" onClick={() => window.print()}>
            <Printer />
            Print report
          </button>
        </div>
      </div>
      <div className="filters card">
        <label>
          Period
          <Select
            aria-label="Period"
            value={preset || ''}
            placeholder="Custom dates"
            options={['This month', 'Last month', 'Last 90 days', 'This year', 'All time']}
            onChange={(e) => e.target.value && setRange(period(e.target.value))}
          />
        </label>
        <label>
          From
          <input
            type="date"
            value={from}
            max={to || today()}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label>
          To
          <input
            type="date"
            value={to}
            min={from}
            max={today()}
            onChange={(e) => setTo(e.target.value || today())}
          />
        </label>
      </div>
      {invalid && (
        <div className="error" role="alert">
          The start date is after the end date. Choose an earlier start date.
        </div>
      )}
      <Summary items={headings.slice(0, 3).map((k, i) => [k, money(totals[i])])} />
      <article className="card">
        <div className="cardHead">
          <h2>Performance by product</h2>
        </div>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Product</th>
                {headings.map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {db.products.map((p) => (
                <tr key={p.id}>
                  <td>
                    <strong>{p.name}</strong>
                  </td>
                  {stats(list.filter((r) => r.product === p.id)).map((v, i) => (
                    <td key={i}>{money(v)}</td>
                  ))}
                </tr>
              ))}
              <tr>
                <td>Total</td>
                {totals.map((v, i) => (
                  <td key={i}>
                    <strong>{money(v)}</strong>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
        <p className="padded">
          Gross profit deducts the cost of goods sold and transport. Stock losses are shown separately.
          Balances reflect current payments against trades in this period.
        </p>
      </article>
      <PriceTable from={from} to={to} />
      <article className="card">
        <div className="cardHead">
          <h2>Outstanding balances from this period</h2>
        </div>
        <Outstanding rows={list.filter((r) => r.due > 0)} />
      </article>
      <Aging />
    </>
  )
}
