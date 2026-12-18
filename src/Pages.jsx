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
} from 'lucide-react'
import { today, id, displayDate, sum, money, types, validate } from './ledger'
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
  tradeExport,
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
          <p>{list.length} transactions</p>
        </div>
        <div className="actions">
          <Export name={page} rows={tradeExport(list)} />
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
  const [where, choose] = useState(''),
    [q, search] = useState('')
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
                      <button className="plain">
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
        <Transactions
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
                      <button className="plain">
                        <strong>{c.name}</strong>
                      </button>
                      <small>{c.phone}</small>
                    </td>
                    <td>{c.address || '—'}</td>
                    <td>{c.count}</td>
                    <td>{money(c.value)}</td>
                    <td>{money(c.due)}</td>
                    <td>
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
export function Edit({ kind, item, transfer }) {
  const { db, save } = useApp()
  const product = kind === 'Product',
    key = product ? 'products' : kind === 'Warehouse' ? 'warehouses' : 'contacts'
  function submit(e) {
    e.preventDefault()
    const data = Object.fromEntries(new FormData(e.target))
    const value = {
      id: item?.id || id(),
      name: data.name.trim(),
      ...(product
        ? { threshold: Math.round(Number(data.threshold) * 1000) }
        : { address: data.address.trim() }),
      ...(key === 'contacts' ? { phone: data.phone, role: kind } : {}),
    }
    save(
      { ...db, [key]: item ? db[key].map((i) => (i.id === item.id ? value : i)) : [...db[key], value] },
      kind + (item ? ' updated' : ' added'),
    )
  }
  return (
    <Modal title={(item ? 'Edit ' : 'Add ') + kind.toLowerCase()}>
      {transfer && <p>Add a second warehouse before transferring stock.</p>}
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
        <Submit label={item ? 'Save changes' : 'Add ' + kind.toLowerCase()} />
      </form>
    </Modal>
  )
}
export function Item({ item }) {
  const { open, rows, catalog } = useApp()
  const product = !item.role,
    records = rows.filter((r) => item.id === (product ? r.product : r.contact))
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
          <NewTrade type={item.role === 'Buyer' ? 'Sale' : 'Purchase'} contact={item.id} />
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
                ['Outstanding', money(sum(records, (r) => r.due))],
              ]
        }
      />
      {product && (
        <>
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
export function Reports() {
  const { db, rows } = useApp()
  const [from, setFrom] = useState(today().slice(0, 7) + '-01'),
    [to, setTo] = useState(today())
  const list = rows.filter((r) => r.date >= from && r.date <= to)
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
        <h1>Trading report</h1>
        <div className="actions">
          <Export rows={tradeExport(list)} name="report" />
          <button className="btn primary" onClick={() => window.print()}>
            <Printer />
            Print report
          </button>
        </div>
      </div>
      <div className="filters card">
        <label>
          From
          <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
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
      <article className="card">
        <div className="cardHead">
          <h2>Outstanding balances</h2>
        </div>
        <Transactions rows={list.filter((r) => r.due > 0)} />
      </article>
    </>
  )
}
export function Settings() {
  const { db, save, workspace, switchTo, busy, fail } = useApp(),
    [file, setFile] = useState(null)
  async function read(e) {
    setFile(null)
    if (!e.target.files.length) return
    try {
      const data = JSON.parse(await e.target.files[0].text())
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
          onSubmit={(e) => {
            e.preventDefault()
            save({ ...db, profile: Object.fromEntries(new FormData(e.target)) }, 'Profile updated')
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
            <input hidden type="file" accept=".json" onChange={read} />
          </label>
        </div>
        {file && (
          <div className="confirm">
            <p>
              Replace all records in this workspace with {file.profile.business} ({file.entries.length}{' '}
              transactions)? This cannot be undone.
            </p>
            <div className="actions">
              <button className="btn" onClick={() => setFile(null)}>
                Cancel
              </button>
              <button
                className="btn danger"
                disabled={busy}
                onClick={() => save(file, 'Backup restored', true)}
              >
                Replace workspace
              </button>
            </div>
          </div>
        )}
      </article>
    </>
  )
}
// Placeholder dialogs registered in main.jsx (keys 'statement' and 'contactPayment').
// Both receive { item } where item is a contact from db.contacts.
export function Statement({ item }) {
  return <Modal title={item.name + ' · Statement'} wide />
}
export function ContactPayment({ item }) {
  return <Modal title={'Record payment · ' + item.name} />
}
