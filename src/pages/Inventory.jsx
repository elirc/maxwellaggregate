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

export function Inventory() {
  const { db, stock, open, rows } = useApp()
  const [chosen, choose] = useState(''),
    [q, search] = useState('')
  // A deleted warehouse must not stay selected.
  const where = db.warehouses.some((w) => w.id === chosen) ? chosen : ''
  const list = stock
    .filter((p) => matches(q, p.name))
    .map((p) => {
      const lots = p.batches.filter((l) => !where || l.warehouse === where)
      return { ...p, qty: sum(lots, (l) => l.qty), cost: sum(lots, (l) => l.cost) }
    })
  return (
    <>
      <div className="toolbar">
        <div>
          <h1>Warehouse stock</h1>
          <p>Products and storage locations</p>
        </div>
        <div className="actions">
          <button className="btn" onClick={() => open('edit', { kind: 'Warehouse' })}>
            <Plus />
            Warehouse
          </button>
          <button className="btn primary" onClick={() => open('edit', { kind: 'Product' })}>
            <Plus />
            Add product
          </button>
        </div>
      </div>
      <Summary
        items={[
          [
            where ? db.warehouses.find((w) => w.id === where).name : 'Stock on hand',
            weight(sum(list, (p) => p.qty)),
          ],
          ['Stock value', money(sum(list, (p) => p.cost))],
          ['Products', list.length],
        ]}
      />
      <article className="card">
        <div className="filters">
          <Filter placeholder="Find product…" value={q} onChange={search} />
          <Select
            options={db.warehouses}
            placeholder="All warehouses"
            aria-label="Warehouse"
            value={where}
            onChange={(e) => choose(e.target.value)}
          />
          <Export
            name="stock"
            rows={list.map((p) => ({
              Product: p.name,
              Warehouse: db.warehouses.find((w) => w.id === where)?.name || 'All',
              'Weight (kg)': p.qty / 1000,
              'Stock value (NGN)': p.cost / 100,
            }))}
          />
        </div>
        {list.length ? (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Available</th>
                  <th>Stock value</th>
                  <th>{where ? 'Location status' : 'Status'}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {list.map((p) => (
                  <tr
                    key={p.id}
                    onClick={() => open('stock', { item: stock.find((a) => a.id === p.id) })}
                  >
                    <td>
                      <button className="plain" aria-label={'Open product ' + p.name}>
                        <strong>{p.name}</strong>
                      </button>
                    </td>
                    <td>{weight(p.qty)}</td>
                    <td>{money(p.cost)}</td>
                    <td>
                      <Status
                        status={
                          !p.qty
                            ? 'Out of stock'
                            : !where && p.qty <= p.threshold
                              ? 'Low stock'
                              : 'In stock'
                        }
                      />
                    </td>
                    <td>
                      <ChevronRight />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>Add a product or record a purchase to track stock.</Empty>
        )}
        <div className="filters">
          <NewTrade type="Purchase" warehouse={where || undefined} />
          <button
            className="btn"
            onClick={() =>
              db.warehouses.length < 2
                ? open('edit', { kind: 'Warehouse', transfer: true })
                : open('trade', { type: 'Transfer', warehouse: where || undefined })
            }
          >
            <ArrowRightLeft />
            Transfer stock
          </button>
          <button
            className="btn"
            onClick={() => open('trade', { type: 'Loss', warehouse: where || undefined })}
          >
            <PackageMinus />
            Record loss
          </button>
        </div>
      </article>
      <article className="card padded">
        <h2>Warehouses</h2>
        {db.warehouses.map((w) => (
          <button
            key={w.id}
            className="result"
            onClick={() => open('edit', { kind: 'Warehouse', item: w })}
          >
            <Warehouse />
            <span>
              {w.name}
              <small>{w.address}</small>
            </span>
            {weight(sum(stock, (p) => sum(p.batches, (l) => (l.warehouse === w.id ? l.qty : 0))))}
            <Pencil />
          </button>
        ))}
      </article>
      <article className="card">
        <div className="cardHead">
          <h2>Transfers and losses</h2>
        </div>
        <Movements
          rows={rows.filter((r) => !r.value && (!where || [r.warehouse, r.to].includes(where)))}
        />
      </article>
    </>
  )
}
