import React, { useState } from 'react'
import { Pencil, Printer, Trash2, ArrowRight, Plus } from 'lucide-react'
import { today, id, money, displayDate, grams, total, sum } from './ledger'
import { Modal, Submit, Select, useApp, weight, quantity, partners, Summary, Status } from './ui'
const entriesOf = (list, entry) => list.map((e) => (e.id === entry.id ? entry : e))
const val = (n) => Math.round(Number(n) * 100)
function Pick({ label, list, value, change, allowNew }) {
  return (
    <label>
      {label}
      <Select
        aria-label={label}
        required
        placeholder={'Select ' + label.toLowerCase()}
        value={value}
        options={allowNew ? [{ id: 'new', name: '+ Add new ' + label.toLowerCase() }, ...list] : list}
        onChange={(e) => change(e.target.value)}
      />
    </label>
  )
}
export function Trade({ type, row, contact = '', product = '', warehouse }) {
  const { db, stock, save, fail } = useApp()
  const original = db.entries.find((e) => e.id === row?.id)
  const role = partners[type],
    buy = type === 'Purchase'
  const [t, set] = useState(
    original || {
      id: id(),
      type,
      contact: contact || (role && !db.contacts.some((c) => c.role === role) ? 'new' : ''),
      product: product || (!db.products.length && buy ? 'new' : ''),
      warehouse: warehouse || db.warehouses[0].id,
      to: '',
      date: today(),
      unit: 'kg',
      units: 0,
      bag: 50,
      rate: 0,
      fee: 0,
      note: '',
      payments: [],
    },
  )
  const [newContact, setContact] = useState(''),
    [newProduct, setProduct] = useState(''),
    [phone, setPhone] = useState('')
  const [payment, setPayment] = useState('Paid'),
    [partial, setPartial] = useState('')
  const patch = (fields) => set({ ...t, ...fields })
  const field = (k) => ({ value: t[k] ?? '', onChange: (e) => patch({ [k]: e.target.value }) })
  const number = (k, scale) => ({
    type: 'number',
    step: 1 / scale,
    min: 1 / scale,
    required: true,
    defaultValue: t[k] ? t[k] / scale : '',
    placeholder: '0',
    onChange: (e) => patch({ [k]: Math.round(Number(e.target.value) * scale) }),
  })
  const available = sum(
    stock.find((p) => p.id === t.product)?.batches.filter((l) => l.warehouse === t.warehouse) || [],
    (l) => l.qty,
  )
  const value = Number.isSafeInteger(t.units) && Number.isSafeInteger(t.rate) ? total(t) : 0
  function submit(e) {
    e.preventDefault()
    const data = structuredClone(db),
      entry = { ...t }
    if (t.contact === 'new') {
      entry.contact = id()
      data.contacts.push({ id: entry.contact, name: newContact.trim(), phone, address: '', role })
    }
    if (t.product === 'new') {
      entry.product = id()
      data.products.push({ id: entry.product, name: newProduct.trim(), threshold: 0 })
    }
    if (original) {
      if (value < row.paid)
        return fail('The total is less than payments already recorded. Correct the payments first.')
      data.entries = entriesOf(db.entries, entry)
    } else {
      if (role && payment !== 'Unpaid') {
        const amount = payment === 'Paid' ? value : val(partial)
        if (payment === 'Partial' && amount >= value)
          return fail('Partial payment must be less than the total.')
        entry.payments = [{ id: id(), amount, date: t.date }]
      }
      data.entries.push(entry)
    }
    save(data, type + (original ? ' updated' : ' recorded'))
  }
  return (
    <Modal title={(original ? 'Edit ' : 'Record ') + type.toLowerCase()} wide>
      <form onSubmit={submit}>
        <div className="fields">
          {role && (
            <Pick
              label={role}
              list={db.contacts.filter((c) => c.role === role)}
              allowNew
              value={t.contact}
              change={(contact) => patch({ contact })}
            />
          )}
          <label>
            Date
            <input type="date" {...field('date')} max={today()} required />
          </label>
          {t.contact === 'new' && (
            <>
              <label>
                {role} name
                <input
                  required
                  maxLength={80}
                  value={newContact}
                  onChange={(e) => setContact(e.target.value)}
                />
              </label>
              <label>
                Phone (optional)
                <input
                  type="tel"
                  maxLength={40}
                  placeholder="+234"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </label>
            </>
          )}
          <Pick
            label="Product"
            list={db.products}
            value={t.product}
            change={(product) => patch({ product })}
            allowNew={buy}
          />
          {t.product === 'new' && (
            <label>
              Product name
              <input
                required
                maxLength={80}
                value={newProduct}
                onChange={(e) => setProduct(e.target.value)}
                placeholder="e.g. Maize"
              />
            </label>
          )}
          <Pick
            label={type === 'Transfer' ? 'From warehouse' : 'Warehouse'}
            list={db.warehouses}
            value={t.warehouse}
            change={(warehouse) => patch({ warehouse })}
          />
          {type === 'Transfer' && (
            <Pick
              label="To warehouse"
              list={db.warehouses.filter((x) => x.id !== t.warehouse)}
              value={t.to}
              change={(to) => patch({ to })}
            />
          )}
          {!buy && (
            <div className="note full">
              {!db.products.length
                ? 'Record a purchase first to bring stock into your warehouse.'
                : t.product
                  ? 'Currently in this warehouse · ' + weight(available)
                  : 'Select a product to see available stock.'}
            </div>
          )}
          <label>
            Quantity
            <input {...number('units', 1000)} step={t.unit === 'bags' ? 1 : 0.001} />
          </label>
          <label>
            Unit
            <Select
              {...field('unit')}
              options={[
                { id: 'kg', name: 'Kilograms (kg)' },
                { id: 'bags', name: 'Bags' },
                { id: 't', name: 'Tonnes (t)' },
              ]}
            />
          </label>
          {t.unit === 'bags' && (
            <label>
              Weight per bag (kg)
              <input {...number('bag', 1)} max={1000} />
            </label>
          )}
          {role && (
            <>
              <label>
                Price per {t.unit === 'bags' ? 'bag' : t.unit} (₦)
                <input {...number('rate', 100)} />
              </label>
              <label>
                Transport cost (₦)
                <input {...number('fee', 100)} required={false} min="0" />
              </label>
              {!original && (
                <>
                  <label>
                    Payment status
                    <Select
                      value={payment}
                      onChange={(e) => setPayment(e.target.value)}
                      options={['Paid', 'Partial', 'Unpaid']}
                    />
                  </label>
                  {payment === 'Partial' && (
                    <label>
                      Amount paid (₦)
                      <input
                        type="number"
                        step=".01"
                        min=".01"
                        required
                        value={partial}
                        onChange={(e) => setPartial(e.target.value)}
                      />
                    </label>
                  )}
                </>
              )}
            </>
          )}
          <label className="full">
            Notes (optional)
            <input
              {...field('note')}
              maxLength={500}
              placeholder="Vehicle, waybill, grade or other details"
            />
          </label>
        </div>
        <div className="total">
          <span>{weight(grams(t))}</span>
          {role && <strong>Total · {money(value)}</strong>}
        </div>
        {original && (
          <p>
            Recorded payments stay unchanged. Editing a past entry recalculates stock and batch costs.
          </p>
        )}
        <Submit label={original ? 'Save changes' : 'Record ' + type.toLowerCase()} />
      </form>
    </Modal>
  )
}
export function Detail({ row: r }) {
  const { db, rows, open, save, busy } = useApp()
  const [pay, setPay] = useState(false),
    [amount, setAmount] = useState(r.due / 100),
    [date, setDate] = useState(today())
  const [deleting, setDeleting] = useState(null)
  const original = db.entries.find((e) => e.id === r.id)
  const uses = rows.flatMap((row) =>
    row.sources.filter((l) => l.source.id === r.id).map((l) => ({ ...l, source: row })),
  )
  function payments(list) {
    save({ ...db, entries: entriesOf(db.entries, { ...original, payments: list }) }, 'Payments updated')
  }
  function remove() {
    if (deleting === 'transaction')
      save({ ...db, entries: db.entries.filter((e) => e.id !== r.id) }, 'Transaction removed')
    else payments(r.payments.filter((e) => e.id !== deleting))
  }
  return (
    <Modal title={r.type + ' · ' + r.ref} wide>
      <div className="receipt">
        <h2>{db.profile.business}</h2>
        {db.profile.address} {db.profile.phone}
      </div>
      <div className="pair">
        <span>{displayDate(r.date)}</span>
        {!!r.value && <Status status={r.status} />}
      </div>
      <h1>
        {r.item.name} · {quantity(r)}
      </h1>
      <dl>
        {r.person && (
          <>
            <dt>{partners[r.type]}</dt>
            <dd>
              {r.person.name} {r.person.phone}
            </dd>
          </>
        )}
        <dt>Warehouse</dt>
        <dd>
          {r.location.name}
          {r.destination ? ' → ' + r.destination.name : ''}
        </dd>
        <dt>Net weight</dt>
        <dd>{weight(r.qty)}</dd>
        {!!r.value && (
          <>
            <dt>Unit price</dt>
            <dd>{money(r.rate)}</dd>
            <dt>Total</dt>
            <dd>{money(r.value)}</dd>
          </>
        )}
      </dl>
      {!!r.value && (
        <Summary
          items={[
            ['Paid', money(r.paid)],
            ['Outstanding', money(r.due)],
          ]}
        />
      )}
      <div className="private">
        <dl>
          {!!r.value && (
            <>
              <dt>Transport</dt>
              <dd>{money(r.fee)}</dd>
            </>
          )}
          {r.type !== 'Purchase' && (
            <>
              <dt>Stock cost</dt>
              <dd>{money(r.cost)}</dd>
            </>
          )}
          {r.type === 'Sale' && (
            <>
              <dt>Gross profit</dt>
              <dd>{money(r.profit)}</dd>
            </>
          )}
          {r.note && (
            <>
              <dt>Notes</dt>
              <dd>{r.note}</dd>
            </>
          )}
        </dl>
      </div>
      {!!r.value && (
        <>
          <div className="pair">
            <h3>Payments</h3>
            {r.due > 0 && !pay && (
              <button
                className="link"
                onClick={() => {
                  setPay(true)
                  setDeleting(null)
                }}
              >
                <Plus />
                Add payment
              </button>
            )}
          </div>
          {r.payments.map((p) => (
            <div key={p.id} className="pair line">
              <span>{displayDate(p.date)}</span>
              <b>{money(p.amount)}</b>
              <button
                className="icon"
                aria-label="Remove payment"
                onClick={() => {
                  setPay(false)
                  setDeleting(p.id)
                }}
              >
                <Trash2 size={15} />
              </button>
            </div>
          ))}
          {pay && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                payments([...r.payments, { id: id(), date, amount: val(amount) }])
              }}
            >
              <div className="fields">
                <label>
                  Payment (₦)
                  <input
                    type="number"
                    min=".01"
                    step=".01"
                    required
                    max={r.due / 100}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </label>
                <label>
                  Date
                  <input
                    type="date"
                    min={r.date}
                    max={today()}
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </label>
              </div>
              <button disabled={busy} className="btn primary">
                Save payment
              </button>
            </form>
          )}
        </>
      )}
      <div className="private">
        {Boolean(r.sources.length || uses.length) && (
          <>
            <h3>
              {r.sources.length ? 'Source purchases · FIFO' : 'Stock movements from this purchase'}
            </h3>
            {(r.sources.length ? r.sources : uses).map(({ source, qty }, i) => (
              <button className="result" key={i} onClick={() => open('detail', { row: source })}>
                <span>
                  {source.ref} · {source.person?.name || source.type}
                  <small>
                    {displayDate(source.date)} · {source.location.name}
                  </small>
                </span>
                {weight(qty)}
                <ArrowRight />
              </button>
            ))}
          </>
        )}
        {deleting ? (
          <div className="confirm">
            <p>
              Remove this {deleting === 'transaction' ? 'transaction and its payments' : 'payment'}? This
              cannot be undone.
            </p>
            <div className="actions">
              <button className="btn" onClick={() => setDeleting(null)}>
                Cancel
              </button>
              <button disabled={busy} className="btn danger" onClick={remove}>
                Remove
              </button>
            </div>
          </div>
        ) : (
          <div className="actions end">
            <button
              className="icon red"
              aria-label="Delete transaction"
              onClick={() => {
                setPay(false)
                setDeleting('transaction')
              }}
            >
              <Trash2 />
            </button>
            <button className="btn" onClick={() => window.print()}>
              <Printer />
              Print
            </button>
            <button className="btn primary" onClick={() => open('trade', { row: r, type: r.type })}>
              <Pencil />
              Edit
            </button>
          </div>
        )}
      </div>
    </Modal>
  )
}
