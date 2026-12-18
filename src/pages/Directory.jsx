import React, { useState } from 'react'
import { Plus, Pencil, ChevronRight, ArrowRight, FileText, HandCoins, Trash2 } from 'lucide-react'
import { id, displayDate, sum, money, num, unitTypes } from '../ledger'
import { references, league, balanceOf, stockHealth, priceTrend } from '../insights'
import { Nil, whole, ProductPrices, plural, nameTaken, takenMessage, byName, toKobo, stopWheel } from '../Features'
import { Lines } from '../charts'
import {
  Modal,
  Submit,
  Select,
  useApp,
  weight,
  Summary,
  Export,
  Filter,
  Transactions,
  NewTrade,
  matches,
  Empty,
} from '../ui'

// What a contact owes or is owed, in the words used across the app.
const owedLabel = (role) => (role === 'Buyer' ? 'Owes you' : 'You owe')
const days = (n) => (n == null ? '—' : num(n) + (n === 1 ? ' day' : ' days'))
// Average days to pay: 0 means paid on the day of the trade.
const payDays = (n) => (n === 0 ? 'Same day' : days(n))
// Overdue money per contact (row.overdue comes from calculate()).
function overdueBy(rows) {
  const m = new Map()
  for (const r of rows) if (r.overdue) m.set(r.contact, (m.get(r.contact) || 0) + r.due)
  return m
}

export function Directory({ page }) {
  const role = page.slice(0, -1),
    buyer = role === 'Buyer',
    { db, rows, open } = useApp(),
    [q, search] = useState('')
  const stats = new Map(league(rows, role).map((c) => [c.contact.id, c]))
  const late = overdueBy(rows)
  const everyone = db.contacts.filter((c) => c.role === role)
  const list = byName(everyone.filter((c) => matches(q, c.name, c.phone, c.address))).map((c) => {
    const s = stats.get(c.id)
    return {
      ...c,
      trades: s?.trades || 0,
      qty: s?.qty || 0,
      value: s?.value || 0,
      profit: s?.profit || 0,
      due: s?.due || 0,
      daysToPay: s?.daysToPay ?? null,
      lastDate: s?.lastDate || '',
      overdue: late.get(c.id) || 0,
    }
  })
  const owed = sum(everyone, (c) => stats.get(c.id)?.due || 0),
    overdue = sum(everyone, (c) => late.get(c.id) || 0),
    lateCount = everyone.filter((c) => late.get(c.id)).length
  return (
    <>
      <div className="toolbar">
        <div>
          <h1>{page}</h1>
          <p>{plural(everyone.length, role.toLowerCase())}</p>
        </div>
        <div className="actions">
          <Export
            name={page}
            rows={list.map((c) => ({
              Name: c.name,
              Phone: c.phone,
              Location: c.address,
              Trades: c.trades,
              'Last trade': c.lastDate,
              'Weight traded (kg)': c.qty / 1000,
              'Total (NGN)': c.value / 100,
              ...(buyer ? { 'Gross profit (NGN)': c.profit / 100 } : {}),
              'Average days to pay': c.daysToPay ?? '',
              [owedLabel(role) + ' (NGN)']: c.due / 100,
              'Overdue (NGN)': c.overdue / 100,
              'Payment terms (days)': c.terms || '',
              ...(buyer ? { 'Credit limit (NGN)': c.limit ? c.limit / 100 : '' } : {}),
            }))}
          />
          <button className="btn primary" onClick={() => open('edit', { kind: role })}>
            <Plus />
            Add {role.toLowerCase()}
          </button>
        </div>
      </div>
      <div className="tiles">
        <div className="tile">
          <span>{page}</span>
          <strong>{everyone.length}</strong>
          <small className="hint">
            {everyone.filter((c) => stats.has(c.id)).length} with trades
          </small>
        </div>
        <div className="tile">
          <span>{buyer ? 'Buyers owe you' : 'You owe suppliers'}</span>
          <strong>{whole(owed)}</strong>
          <small className="hint">
            {plural(everyone.filter((c) => stats.get(c.id)?.due).length, role.toLowerCase())}
          </small>
        </div>
        <div className={'tile' + (overdue ? ' bad' : '')}>
          <span>Overdue</span>
          <strong>{whole(overdue)}</strong>
          <small className="hint">
            {overdue ? plural(lateCount, role.toLowerCase()) + ' past the due date' : 'Nothing past its due date'}
          </small>
        </div>
      </div>
      <article className="card">
        <div className="filters">
          <Filter value={q} onChange={search} placeholder={'Search ' + page.toLowerCase() + '…'} />
        </div>
        {list.length ? (
          <div className="scroll">
            <table className="dirTable cards">
              <thead>
                <tr>
                  <th>{role}</th>
                  <th className="num">{owedLabel(role)}</th>
                  <th className="num">Overdue</th>
                  <th className="num">Total value</th>
                  {buyer && <th className="num bHide xl">Gross profit</th>}
                  <th className="num bHide">Trades</th>
                  <th className="num bHide xl">Weight</th>
                  <th className="nowrap">Last trade</th>
                  <th className="num bHide xl">Days to pay</th>
                  <th>
                    <span className="sr">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.map((c) => (
                  <tr
                    key={c.id}
                    onClick={() => open('person', { item: db.contacts.find((a) => a.id === c.id) })}
                  >
                    <td className="cardTitle">
                      <button className="plain" aria-label={'Open ' + role.toLowerCase() + ' ' + c.name}>
                        <strong>{c.name}</strong>
                      </button>
                      <small>{[c.phone, c.address].filter(Boolean).join(' · ')}</small>
                    </td>
                    <td className="num" data-label={owedLabel(role)}>
                      {c.due ? whole(c.due) : <Nil />}
                    </td>
                    <td className={'num' + (c.overdue ? ' late' : '')} data-label="Overdue">
                      {c.overdue ? whole(c.overdue) : <Nil />}
                    </td>
                    <td className="num" data-label="Total value">
                      {whole(c.value)}
                    </td>
                    {buyer && (
                      <td className={'num bHide xl' + (c.profit < 0 ? ' red' : '')} data-label="Gross profit">
                        {whole(c.profit)}
                      </td>
                    )}
                    <td className="num bHide" data-label="Trades">
                      {c.trades}
                    </td>
                    <td className="num bHide xl" data-label="Weight">
                      {c.qty ? weight(c.qty) : <Nil />}
                    </td>
                    <td className="nowrap" data-label="Last trade">
                      {c.lastDate ? displayDate(c.lastDate) : <Nil />}
                    </td>
                    <td className="num bHide xl" data-label="Days to pay">
                      {c.daysToPay == null ? <Nil /> : payDays(c.daysToPay)}
                    </td>
                    <td className="rowActions cardChevron">
                      <button
                        className="icon"
                        aria-label={'Statement for ' + c.name}
                        title="Statement"
                        disabled={!c.trades}
                        onClick={(e) => {
                          e.stopPropagation()
                          open('statement', { item: db.contacts.find((a) => a.id === c.id) })
                        }}
                      >
                        <FileText />
                      </button>
                      <ChevronRight />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>
            {everyone.length ? 'No ' + page.toLowerCase() + ' match your search' : 'No ' + page.toLowerCase() + ' yet'}
          </Empty>
        )}
      </article>
    </>
  )
}

export function Edit({ kind, item: stale, transfer }) {
  const { db, save, busy, open, fail } = useApp()
  const product = kind === 'Product',
    contact = kind === 'Supplier' || kind === 'Buyer',
    key = product ? 'products' : kind === 'Warehouse' ? 'warehouses' : 'contacts'
  const item = stale && (db[key].find((i) => i.id === stale.id) || stale)
  const [deleting, setDeleting] = useState(false)
  const [unit, setUnit] = useState(item?.unit || 'kg')
  const [limit, setLimit] = useState(item?.limit ? String(item.limit / 100) : '0')
  const uses = item ? references(db, item.id) : 0,
    last = key === 'warehouses' && db.warehouses.length < 2
  async function submit(e) {
    e.preventDefault()
    const data = Object.fromEntries(new FormData(e.target))
    const name = data.name.trim()
    if (nameTaken(db[key], name, { except: item?.id, role: contact ? kind : undefined }))
      return fail(takenMessage(kind.toLowerCase(), name))
    // Keep fields this form does not show (and any added later).
    const value = { ...(item || {}), id: item?.id || id(), name }
    if (product) {
      value.threshold = Math.round(Number(data.threshold) * 1000)
      value.unit = unitTypes.includes(data.unit) ? data.unit : 'kg'
      value.bag = data.unit === 'bags' ? Math.round(Number(data.bag)) : item?.bag || 50
    } else value.address = data.address.trim()
    if (contact) {
      value.phone = data.phone.trim()
      value.role = kind
      value.terms = Math.round(Number(data.terms) || 0)
      value.limit = kind === 'Buyer' ? toKobo(data.limit || 0) : item?.limit || 0
    }
    delete value.batches
    for (const k of ['qty', 'cost']) if (product) delete value[k]
    const ok = await save(
      { ...db, [key]: item ? db[key].map((i) => (i.id === item.id ? value : i)) : [...db[key], value] },
      kind + (item ? ' updated' : ' added'),
    )
    // Coming from "Transfer stock" with one warehouse: continue to the transfer form.
    if (ok && transfer && !item) open('trade', { type: 'Transfer' })
  }
  function remove() {
    save({ ...db, [key]: db[key].filter((i) => i.id !== item.id) }, kind + ' deleted')
  }
  return (
    <Modal title={(item ? 'Edit ' : 'Add ') + kind.toLowerCase()}>
      {transfer && <p>Add a second warehouse before transferring stock.</p>}
      {item && (
        <p className="hint">
          {uses
            ? `Used in ${plural(uses, 'transaction')}, so it cannot be deleted.`
            : last
              ? 'This is your only warehouse, so it cannot be deleted.'
              : 'Not used in any transaction.'}
        </p>
      )}
      <form onSubmit={submit}>
        <div className="fields">
          <label className="full">
            {kind} name
            <input autoFocus required name="name" maxLength={80} defaultValue={item?.name} />
          </label>
          {contact && (
            <label>
              Phone
              <input
                type="tel"
                name="phone"
                maxLength={40}
                placeholder="0803 123 4567"
                defaultValue={item?.phone}
              />
            </label>
          )}
          {product ? (
            <>
              <label className="full">
                Warn me when stock falls to (kg)
                <input
                  type="number"
                  name="threshold"
                  min={0}
                  required
                  step=".001"
                  onWheel={stopWheel}
                  defaultValue={(item?.threshold || 0) / 1000}
                />
                <small className="hint">Counted across all warehouses. 0 = only when it runs out.</small>
              </label>
              <label>
                Usual unit
                <Select
                  name="unit"
                  aria-label="Usual unit"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  options={[
                    { id: 'kg', name: 'Kilograms (kg)' },
                    { id: 'bags', name: 'Bags' },
                    { id: 't', name: 'Tonnes (t)' },
                  ]}
                />
                <small className="hint">New purchases and sales of this product start with it.</small>
              </label>
              {unit === 'bags' && (
                <label>
                  Usual bag weight (kg)
                  <input
                    type="number"
                    name="bag"
                    min={1}
                    max={1000}
                    step={1}
                    required
                    onWheel={stopWheel}
                    defaultValue={item?.bag || 50}
                  />
                </label>
              )}
            </>
          ) : (
            <label className={contact ? '' : 'full'}>
              {contact ? 'Town or address' : 'Location / address'}
              <input name="address" maxLength={250} defaultValue={item?.address} />
            </label>
          )}
          {contact && (
            <>
              <label>
                Payment terms (days)
                <input
                  type="number"
                  name="terms"
                  min={0}
                  max={365}
                  step={1}
                  onWheel={stopWheel}
                  defaultValue={item?.terms || 0}
                />
                <small className="hint">
                  Sets the due date on new {kind === 'Buyer' ? 'sales' : 'purchases'} that are not
                  paid in full. 0 = no due date.
                </small>
              </label>
              {kind === 'Buyer' && (
                <label>
                  Credit limit (₦)
                  <input
                    type="number"
                    inputMode="decimal"
                    name="limit"
                    min={0}
                    max={1e12}
                    step=".01"
                    onWheel={stopWheel}
                    value={limit}
                    onChange={(e) => setLimit(e.target.value)}
                  />
                  <small className="hint">
                    {toKobo(limit) > 0 && <b>{money(toKobo(limit))}. </b>}
                    The most this buyer should owe you. You are warned on a sale that goes over it. 0 =
                    no limit.
                  </small>
                </label>
              )}
            </>
          )}
        </div>
        {deleting ? (
          <div className="confirm">
            <p>
              Delete {kind.toLowerCase()} {item.name}? You can undo this right after.
            </p>
            <div className="actions">
              <button type="button" className="btn" onClick={() => setDeleting(false)}>
                Cancel
              </button>
              <button type="button" className="btn danger" disabled={busy} onClick={remove}>
                Delete {kind.toLowerCase()}
              </button>
            </div>
          </div>
        ) : (
          <Submit label={item ? 'Save changes' : 'Add ' + kind.toLowerCase()}>
            {item && (
              <button
                type="button"
                className="icon red"
                aria-label={'Delete ' + kind.toLowerCase()}
                title={uses || last ? 'In use, cannot be deleted' : 'Delete'}
                disabled={!!uses || last}
                onClick={() => setDeleting(true)}
              >
                <Trash2 />
              </button>
            )}
          </Submit>
        )}
      </form>
    </Modal>
  )
}

export function Item({ item: stale }) {
  const { open, rows, catalog, stock, db } = useApp()
  const product = !stale.role
  // Re-resolve by id: the prop may be stale after a save, or a bare product without stock fields.
  const item =
    (product
      ? stock.find((p) => p.id === stale.id)
      : db.contacts.find((c) => c.id === stale.id)) || stale
  const records = rows.filter((r) => item.id === (product ? r.product : r.contact))
  if (product && !item.batches)
    return (
      <Modal title={item.name}>
        <Empty>This product was deleted.</Empty>
      </Modal>
    )
  return (
    <Modal title={item.name} wide>
      {product ? <ProductSummary item={item} /> : <ContactSummary item={item} records={records} />}
      {product && (
        <>
          <ProductPrices item={item} />
          <PriceChart item={item} />
          <h3>Stock by batch</h3>
          {item.batches.length ? (
            item.batches.map((l, i) => (
              <button className="result" key={i} onClick={() => open('detail', { row: l.source })}>
                <span>
                  {l.source.person?.name} · {l.source.ref}
                  <small>
                    {catalog.get(l.warehouse)?.name} · bought {displayDate(l.source.date)}
                  </small>
                </span>
                {weight(l.qty)}
                <ArrowRight />
              </button>
            ))
          ) : (
            <p>No remaining stock</p>
          )}
        </>
      )}
      <h3>Transaction history</h3>
      <Transactions rows={records} party={false} />
    </Modal>
  )
}

function ProductSummary({ item }) {
  const { open, rows } = useApp()
  const health = stockHealth(rows, [item])[0]
  return (
    <>
      <p>
        {'Low stock alert at ' + weight(item.threshold)}
        {item.unit === 'bags'
          ? ' · usually traded in ' + (item.bag || 50) + ' kg bags'
          : item.unit === 't'
            ? ' · usually traded in tonnes'
            : ''}
      </p>
      <div className="actions">
        <button className="btn" onClick={() => open('edit', { item, kind: 'Product' })}>
          <Pencil />
          Edit
        </button>
        <NewTrade type="Purchase" product={item.id} />
        <NewTrade type="Sale" product={item.id} />
      </div>
      <Summary
        items={[
          ['Stock on hand', weight(item.qty)],
          ['Stock value', money(item.cost)],
          [
            'Days of stock left',
            health?.daysCover == null ? '—' : days(health.daysCover),
          ],
          ['Oldest batch', health?.oldestDate ? days(health.oldestAge) + ' old' : '—'],
        ]}
      />
      {health?.daysCover != null && (
        <p className="hint">
          At the last 30 days’ pace of sales ({weight(health.sold30)}).
          {health.reorder ? ' Time to restock.' : ''}
        </p>
      )}
    </>
  )
}

function PriceChart({ item }) {
  const { rows } = useApp()
  const trend = priceTrend(rows, item.id, 12)
  if (!trend.some((m) => m.avgBuy || m.avgSell)) return null
  return (
    <>
      <h3>Price per kg, last 12 months</h3>
      <Lines
        data={trend.map((m) => ({ label: m.label, a: m.avgBuy, b: m.avgSell }))}
        names={['Avg buying price', 'Avg selling price']}
        format={(v) => money(v) + '/kg'}
        label={'Average buying and selling price per kg of ' + item.name + ', by month'}
        height={150}
      />
    </>
  )
}

function ContactSummary({ item, records }) {
  const { open, rows } = useApp()
  const buyer = item.role === 'Buyer'
  const due = balanceOf(rows, item.id)
  const overdue = sum(
    records.filter((r) => r.overdue),
    (r) => r.due,
  )
  const limit = buyer ? item.limit || 0 : 0
  return (
    <>
      <p>
        {[
          item.role,
          item.phone,
          item.address,
          item.terms ? 'Pays within ' + plural(item.terms, 'day') : '',
          limit ? 'Credit limit ' + money(limit) : '',
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <div className="actions">
        <button className="btn" onClick={() => open('edit', { item, kind: item.role })}>
          <Pencil />
          Edit
        </button>
        <NewTrade type={buyer ? 'Sale' : 'Purchase'} contact={item.id} />
        {due > 0 && (
          <button className="btn" onClick={() => open('contactPayment', { item })}>
            <HandCoins />
            {buyer ? 'Receive payment' : 'Record payment'}
          </button>
        )}
        <button className="btn" disabled={!records.length} onClick={() => open('statement', { item })}>
          <FileText />
          Statement
        </button>
      </div>
      <Summary
        items={[
          ['Quantity', weight(sum(records, (r) => r.qty))],
          ['Total', money(sum(records, (r) => r.value))],
          [owedLabel(item.role), money(due)],
          ['Overdue', overdue ? money(overdue) : '—'],
        ]}
      />
      {limit > 0 && (
        <div className="limit">
          <div
            className={'limitBar' + (due > limit ? ' over' : '')}
            role="img"
            aria-label={`Owes ${money(due)} of a ${money(limit)} credit limit`}
          >
            <i style={{ width: Math.min(100, (due / limit) * 100) + '%' }} />
          </div>
          <small className="hint">
            {due > limit
              ? `${money(due - limit)} over the ${money(limit)} credit limit`
              : `${money(limit - due)} left of the ${money(limit)} credit limit`}
          </small>
        </div>
      )}
      {overdue > 0 && (
        <p className="hint late">
          {plural(records.filter((r) => r.overdue).length, 'trade')} past the due date. Open the
          statement to see which.
        </p>
      )}
    </>
  )
}
