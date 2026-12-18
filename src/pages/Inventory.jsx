import React, { useState, useId } from 'react'
import { Plus, ArrowRightLeft, PackageMinus, Pencil, ChevronRight, Warehouse } from 'lucide-react'
import { sum, money, today } from '../ledger'
import { stockHealth } from '../insights'
import { Movements } from '../Features'
import { Select, useApp, weight, Status, Export, Filter, NewTrade, matches, Empty } from '../ui'

const whole = (k) => money(Math.round(k / 100) * 100)
const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's')
// Status for one product row: out, below its alert level, or selling fast enough to run out soon.
function status(h, located) {
  if (!h.qty) return 'Out of stock'
  if (!located && h.qty <= h.product.threshold) return 'Low stock'
  if (!located && h.reorder) return 'Reorder soon'
  return 'In stock'
}

export function Inventory() {
  const { db, stock, open, rows } = useApp()
  const [chosen, choose] = useState(''),
    [q, search] = useState('')
  const hintId = useId()
  // A deleted warehouse must not stay selected.
  const where = db.warehouses.some((w) => w.id === chosen) ? chosen : ''
  const place = db.warehouses.find((w) => w.id === where)
  const health = stockHealth(rows, stock)
  // Per product figures, limited to the chosen warehouse when there is one.
  const list = health
    .filter((h) => matches(q, h.product.name))
    .map((h) => {
      if (!where) return h
      const lots = h.product.batches.filter((l) => l.warehouse === where)
      const qty = sum(lots, (l) => l.qty)
      const oldestDate = lots.reduce((m, l) => (!m || l.source.date < m ? l.source.date : m), '')
      return {
        ...h,
        qty,
        cost: sum(lots, (l) => l.cost),
        marketValue: h.lastSell ? Math.round((qty * h.lastSell) / 1000) : 0,
        oldestDate,
        oldestAge: oldestDate ? Math.round((Date.parse(today()) - Date.parse(oldestDate)) / 864e5) : 0,
      }
    })
  const total = sum(stock, (p) => p.qty)
  const reorder = health.filter((h) => h.reorder).length
  const noStock = !total
  const perWarehouse = db.warehouses.map((w) => {
    const lots = stock.flatMap((p) => p.batches.filter((l) => l.warehouse === w.id))
    return {
      w,
      qty: sum(lots, (l) => l.qty),
      cost: sum(lots, (l) => l.cost),
    }
  })
  return (
    <>
      <div className="toolbar">
        <div>
          <h1>Warehouse</h1>
          <p>
            Stock on hand by product and location
            {place ? ' · ' + place.name : ''}
          </p>
        </div>
        <div className="actions">
          <button className="btn" onClick={() => open('edit', { kind: 'Product' })}>
            <Plus />
            Add product
          </button>
          <button
            className="btn"
            disabled={noStock}
            aria-describedby={noStock ? hintId : undefined}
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
            disabled={noStock}
            aria-describedby={noStock ? hintId : undefined}
            onClick={() => open('trade', { type: 'Loss', warehouse: where || undefined })}
          >
            <PackageMinus />
            Record loss
          </button>
          <NewTrade type="Purchase" warehouse={where || undefined} />
        </div>
      </div>
      {noStock && (
        <p className="pageHint" id={hintId}>
          Transfers and losses need stock on hand. Record a purchase first.
        </p>
      )}
      <div className="tiles">
        <div className="tile">
          <span>{place ? 'Stock in ' + place.name : 'Stock on hand'}</span>
          <strong>{weight(sum(list, (h) => h.qty))}</strong>
          <small>{plural(list.filter((h) => h.qty).length, 'product')} in stock</small>
        </div>
        <div className="tile">
          <span>Value at cost</span>
          <strong>{whole(sum(list, (h) => h.cost))}</strong>
          <small>What the stock cost you, oldest stock first</small>
        </div>
        <div className="tile">
          <span>Value at last selling price</span>
          <strong>{whole(sum(list, (h) => h.marketValue))}</strong>
          <small>Each product at its latest sale price per kg</small>
        </div>
        <div className={'tile' + (reorder ? ' bad' : '')}>
          <span>To reorder</span>
          <strong>{reorder ? plural(reorder, 'product') : 'None'}</strong>
          <small>At or below the alert level, or under 14 days of stock</small>
        </div>
      </div>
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
            name="Stock"
            rows={list.map((h) => ({
              Product: h.product.name,
              Warehouse: place?.name || 'All',
              'Weight (kg)': h.qty / 1000,
              'Value at cost (NGN)': h.cost / 100,
              'Value at last selling price (NGN)': h.marketValue / 100,
              'Days of cover': where ? '' : (h.daysCover ?? ''),
              'Oldest batch date': h.oldestDate,
            }))}
          />
        </div>
        {list.length ? (
          <div className="scroll">
            <table className="cards">
              <thead>
                <tr>
                  <th>Product</th>
                  <th className="num">On hand</th>
                  <th className="num">Value at cost</th>
                  <th className="num">At last selling price</th>
                  {!where && <th className="num">Days of cover</th>}
                  <th className="num xl">Oldest batch</th>
                  <th>{where ? 'Location status' : 'Status'}</th>
                  <th>
                    <span className="sr">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.map((h) => (
                  <tr key={h.product.id} onClick={() => open('stock', { item: h.product })}>
                    <td className="cardTitle">
                      <button className="plain" aria-label={'Open product ' + h.product.name}>
                        <strong>{h.product.name}</strong>
                      </button>
                    </td>
                    <td className="num" data-label="On hand">
                      {h.qty ? weight(h.qty) : <span className="nil">—</span>}
                    </td>
                    <td className="num" data-label="Value at cost">
                      {h.cost ? whole(h.cost) : <span className="nil">—</span>}
                    </td>
                    <td className="num" data-label="At last selling price">
                      {h.marketValue ? whole(h.marketValue) : <span className="nil">No sales yet</span>}
                    </td>
                    {!where && (
                      <td
                        className="num"
                        data-label="Days of cover"
                        title="Days the stock would last at the last 30 days' sales pace"
                      >
                        {h.daysCover === null || !h.qty ? (
                          <span className="nil">—</span>
                        ) : (
                          plural(h.daysCover, 'day')
                        )}
                      </td>
                    )}
                    <td className="num xl" data-label="Oldest batch">
                      {h.qty && h.oldestDate ? (
                        <span className={h.oldestAge > 90 ? 'aged' : ''}>{plural(h.oldestAge, 'day')} old</span>
                      ) : (
                        <span className="nil">—</span>
                      )}
                    </td>
                    <td data-label="Status">
                      <Status status={status(h, !!where)} />
                    </td>
                    <td className="cardChevron">
                      <ChevronRight size={16} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>
            {stock.length ? 'No products match.' : 'Add a product or record a purchase to track stock.'}
          </Empty>
        )}
      </article>
      <article className="card">
        <div className="cardHead">
          <h2>Warehouses</h2>
          <button className="btn" onClick={() => open('edit', { kind: 'Warehouse' })}>
            <Plus />
            Add warehouse
          </button>
        </div>
        <div className="whGrid">
          {perWarehouse.map(({ w, qty, cost }) => (
            <button
              key={w.id}
              className={'whCard' + (where === w.id ? ' selected' : '')}
              onClick={() => open('edit', { kind: 'Warehouse', item: w })}
            >
              <span className="whName">
                <i>
                  <Warehouse size={18} />
                </i>
                <span>
                  <span className="sr">Edit warehouse </span>
                  {w.name}
                  {w.address && <small>{w.address}</small>}
                </span>
                <Pencil size={15} className="whEdit" />
              </span>
              <span className="whFigures">
                <span>
                  <small>On hand</small>
                  <strong>{qty ? weight(qty) : '0 kg'}</strong>
                </span>
                <span>
                  <small>Value at cost</small>
                  <strong>{cost ? whole(cost) : '₦0'}</strong>
                </span>
                <span>
                  <small>Share</small>
                  <strong>{total ? Math.round((qty / total) * 100) + '%' : '—'}</strong>
                </span>
              </span>
              <span className="meter" aria-hidden="true">
                <b style={{ width: (total ? (qty / total) * 100 : 0) + '%' }} />
              </span>
            </button>
          ))}
        </div>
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
