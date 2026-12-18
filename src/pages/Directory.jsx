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
