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
import { today, id, displayDate, sum, money, types, validate, day } from './ledger'
import { references } from './insights'
import { Aging, PriceTable, ProductPrices, VersionHistory } from './Features'
import { Outstanding, Movements, exportTrades, plural } from './Features'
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
} from './ui'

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
export function Directory({ page }) {
  const role = page.slice(0, -1),
    { db, rows, open } = useApp(),
    [q, search] = useState('')
  const list = db.contacts
    .filter((c) => c.role === role && matches(q, c.name, c.phone, c.address))
    .map((c) => {
      const records = rows.filter((r) => r.contact === c.id)
      return {
        ...c,
        value: sum(records, (r) => r.value),
        due: sum(records, (r) => r.due),
        count: records.length,
      }
    })
  return (
    <>
      <div className="toolbar">
        <h1>{page}</h1>
        <div className="actions">
          <Export
            name={page}
            rows={list.map((c) => ({
              Name: c.name,
              Phone: c.phone,
              Location: c.address,
              'Total (NGN)': c.value / 100,
              'Outstanding (NGN)': c.due / 100,
            }))}
          />
          <button className="btn primary" onClick={() => open('edit', { kind: role })}>
            <Plus />
            Add {role.toLowerCase()}
          </button>
        </div>
      </div>
      <article className="card">
        <div className="filters">
          <Filter value={q} onChange={search} placeholder={'Search ' + page.toLowerCase() + '…'} />
        </div>
        {list.length ? (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>{role}</th>
                  <th>Location</th>
                  <th>Transactions</th>
                  <th>Total value</th>
                  <th>Outstanding</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {list.map((c) => (
                  <tr
                    key={c.id}
                    onClick={() => open('person', { item: db.contacts.find((a) => a.id === c.id) })}
                  >
                    <td>
                      <button className="plain" aria-label={'Open ' + role.toLowerCase() + ' ' + c.name}>
                        <strong>{c.name}</strong>
                      </button>
                      <small>{c.phone}</small>
                    </td>
                    <td>{c.address || '—'}</td>
                    <td>{c.count}</td>
                    <td>{money(c.value)}</td>
                    <td>{money(c.due)}</td>
                    <td className="rowActions">
                      <button
                        className="icon"
                        aria-label={'Statement for ' + c.name}
                        title="Statement"
                        disabled={!c.count}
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
          <Empty>No {page.toLowerCase()} found</Empty>
        )}
      </article>
    </>
  )
}
export function Edit({ kind, item: stale, transfer }) {
  const { db, save, busy, open, fail } = useApp()
  const product = kind === 'Product',
    key = product ? 'products' : kind === 'Warehouse' ? 'warehouses' : 'contacts'
  const item = stale && (db[key].find((i) => i.id === stale.id) || stale)
  const [deleting, setDeleting] = useState(false)
  const uses = item ? references(db, item.id) : 0,
    last = key === 'warehouses' && db.warehouses.length < 2
  async function submit(e) {
    e.preventDefault()
    const data = Object.fromEntries(new FormData(e.target))
    // Name the clash here; validate() can only say "This name is already in use."
    const name = data.name.trim()
    const taken = db[key].some(
      (i) =>
        i.id !== item?.id &&
        (key !== 'contacts' || i.role === kind) &&
        i.name.trim().toLowerCase() === name.toLowerCase(),
    )
    if (taken) return fail(`A ${kind.toLowerCase()} named “${name}” already exists. Use another name.`)
    const value = {
      id: item?.id || id(),
      name: data.name.trim(),
      ...(product
        ? { threshold: Math.round(Number(data.threshold) * 1000) }
        : { address: data.address.trim() }),
      ...(key === 'contacts' ? { phone: data.phone.trim(), role: kind } : {}),
    }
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
            ? `Used in ${uses} transaction${uses > 1 ? 's' : ''}, so it cannot be deleted.`
            : last
              ? 'This is your only warehouse, so it cannot be deleted.'
              : 'Not used in any transaction.'}
        </p>
      )}
      <form onSubmit={submit}>
        <label>
          {kind} name
          <input autoFocus required name="name" maxLength={80} defaultValue={item?.name} />
        </label>
        {key === 'contacts' && (
          <label>
            Phone
            <input
              type="tel"
              name="phone"
              maxLength={40}
              placeholder="+234"
              defaultValue={item?.phone}
            />
          </label>
        )}
        {product ? (
          <label>
            Low stock alert across warehouses (kg)
            <input
              type="number"
              name="threshold"
              min={0}
              required
              step=".001"
              defaultValue={(item?.threshold || 0) / 1000}
            />
          </label>
        ) : (
          <label>
            Location / address
            <input name="address" maxLength={250} defaultValue={item?.address} />
          </label>
        )}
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
  const due = sum(records, (r) => r.due)
  if (product && !item.batches)
    return (
      <Modal title={item.name}>
        <Empty>This product was deleted.</Empty>
      </Modal>
    )
  return (
    <Modal title={item.name} wide>
      <p>
        {product
          ? 'Low stock alert at ' + weight(item.threshold)
          : [item.role, item.phone, item.address].filter(Boolean).join(' · ')}
      </p>
      <div className="actions">
        <button className="btn" onClick={() => open('edit', { item, kind: item.role || 'Product' })}>
          <Pencil />
          Edit
        </button>
        {product ? (
          <>
            <NewTrade type="Purchase" product={item.id} />
            <NewTrade type="Sale" product={item.id} />
          </>
        ) : (
          <>
            <NewTrade type={item.role === 'Buyer' ? 'Sale' : 'Purchase'} contact={item.id} />
            {due > 0 && (
              <button className="btn" onClick={() => open('contactPayment', { item })}>
                <HandCoins />
                {item.role === 'Buyer' ? 'Receive payment' : 'Record payment'}
              </button>
            )}
            <button
              className="btn"
              disabled={!records.length}
              onClick={() => open('statement', { item })}
            >
              <FileText />
              Statement
            </button>
          </>
        )}
      </div>
      <Summary
        items={
          product
            ? [
                ['Stock on hand', weight(item.qty)],
                ['Stock value', money(item.cost)],
              ]
            : [
                ['Quantity', weight(sum(records, (r) => r.qty))],
                ['Total', money(sum(records, (r) => r.value))],
                ['Outstanding', money(due)],
              ]
        }
      />
      {product && (
        <>
          <ProductPrices item={item} />
          <h3>Stock by batch</h3>
          {item.batches.length ? (
            item.batches.map((l, i) => (
              <button className="result" key={i} onClick={() => open('detail', { row: l.source })}>
                <span>
                  {l.source.person.name} · {l.source.ref}
                  <small>
                    {catalog.get(l.warehouse).name} · {displayDate(l.source.date)}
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
      <Transactions rows={records} />
    </Modal>
  )
}
// Reporting periods as [from, to]; an empty start means since the first record.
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
export function Settings() {
  const { db, save, workspace, switchTo, busy, fail } = useApp(),
    [file, setFile] = useState(null)
  async function read(e) {
    setFile(null)
    const chosen = e.target.files[0]
    // Clear the input so choosing the same file again after Cancel still triggers a change.
    e.target.value = ''
    if (!chosen) return
    try {
      const data = JSON.parse(await chosen.text())
      validate(data)
      setFile(data)
      fail('')
    } catch {
      fail('Select a valid CropLedger backup.')
    }
  }
  return (
    <>
      <h1>Settings</h1>
      <article className="card padded">
        <h2>Business profile</h2>
        <form
          key={JSON.stringify(db.profile)}
          onSubmit={(e) => {
            e.preventDefault()
            const profile = Object.fromEntries(
              [...new FormData(e.target)].map(([k, v]) => [k, v.trim()]),
            )
            save({ ...db, profile }, 'Profile updated')
          }}
        >
          <div className="fields">
            {Object.entries({
              business: 'Business name',
              name: 'Your name',
              phone: 'Phone',
              address: 'Address',
            }).map(([k, label]) => (
              <label key={k}>
                {label}
                <input
                  name={k}
                  defaultValue={db.profile[k]}
                  required={k === 'name' || k === 'business'}
                  maxLength={k === 'phone' ? 40 : k === 'address' ? 250 : 80}
                />
              </label>
            ))}
          </div>
          <button disabled={busy} className="btn primary">
            Save changes
          </button>
        </form>
      </article>
      <article className="card padded">
        <h2>{workspace === 'demo' ? 'Demo workspace' : 'Business workspace'}</h2>
        <p>
          Business and sample records are stored separately on this computer. Currency is Nigerian naira.
          Dates use West Africa Time.
        </p>
        <button className="btn" onClick={() => switchTo(workspace === 'demo' ? 'business' : 'demo')}>
          Switch to {workspace === 'demo' ? 'my business' : 'demo'}
          <ArrowRight />
        </button>
      </article>
      <article className="card padded">
        <h2>Backup and restore</h2>
        <p>Keep a private backup of this workspace before changing devices.</p>
        <div className="actions">
          <button className="btn" onClick={() => download(workspace, JSON.stringify(db))}>
            <Download />
            Download backup
          </button>
          <label className="btn">
            <Upload />
            Choose backup
            <input className="fileInput" type="file" accept=".json" onChange={read} />
          </label>
        </div>
        {file && (
          <div className="confirm">
            <p>
              Replace all records in this workspace with {file.profile.business} (
              {plural(file.entries.length, 'transaction')})? The current records stay available under
              Version history.
            </p>
            <div className="actions">
              <button className="btn" onClick={() => setFile(null)}>
                Cancel
              </button>
              <button
                className="btn danger"
                disabled={busy}
                onClick={() => save(file, 'Backup restored', { reset: true })}
              >
                Replace workspace
              </button>
            </div>
          </div>
        )}
      </article>
      <VersionHistory />
    </>
  )
}
// Dialogs registered in main.jsx (keys 'statement' and 'contactPayment'), implemented in Features.jsx.
export { Statement, ContactPayment } from './Features'
