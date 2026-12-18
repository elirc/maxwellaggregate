import React, { useMemo, useState } from 'react'
import { Pencil, Printer, Trash2, ArrowRight, Plus, Copy } from 'lucide-react'
import { today, id, money, displayDate, grams, total, sum, calculate, num } from './ledger'
import { Modal, Submit, Select, useApp, weight, quantity, partners, Summary, Status } from './ui'
const entriesOf = (list, entry) => list.map((e) => (e.id === entry.id ? entry : e))
const val = (n) => Math.round(Number(n) * 100)
// Integer fields are stored scaled (units ×1000, prices in kobo); inputs keep the typed text.
const scales = { units: 1000, bag: 1, rate: 100, fee: 100 }
const shown = (t) =>
  Object.fromEntries(Object.entries(scales).map(([k, s]) => [k, t[k] ? String(t[k] / s) : '']))
const stopWheel = (e) => e.currentTarget.blur()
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
export function Trade({ type, row, copy, contact = '', product = '', warehouse }) {
  const { db, stock, save, fail } = useApp()
  const original = db.entries.find((e) => e.id === row?.id)
  const role = partners[type],
    buy = type === 'Purchase'
  const [t, set] = useState(
    () =>
      original ||
      (copy && {
        ...copy,
        id: id(),
        type,
        to: copy.to || '',
        date: today(),
        payments: [],
      }) || {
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
  const [text, setText] = useState(() => shown(t))
  const [newContact, setContact] = useState(''),
    [newProduct, setProduct] = useState(''),
    [phone, setPhone] = useState('')
  const [payment, setPayment] = useState('Paid'),
    [partial, setPartial] = useState('')
  const patch = (fields) => set({ ...t, ...fields })
  const field = (k) => ({ value: t[k] ?? '', onChange: (e) => patch({ [k]: e.target.value }) })
  const number = (k) => ({
    type: 'number',
    inputMode: 'decimal',
    step: 1 / scales[k],
    min: 1 / scales[k],
    required: true,
    placeholder: '0',
    value: text[k],
    onWheel: stopWheel,
    onChange: (e) => {
      setText({ ...text, [k]: e.target.value })
      patch({ [k]: Math.round(Number(e.target.value) * scales[k]) })
    },
  })
  const qty = grams(t),
    valid = Number.isSafeInteger(qty) && qty > 0
  const value = Number.isSafeInteger(t.units) && Number.isSafeInteger(t.rate) ? total(t) : 0
  // Stock at the source warehouse excluding this entry (an edited sale must not count itself).
  const available = useMemo(() => {
    const at = (list) =>
      sum(
        list.find((p) => p.id === t.product)?.batches.filter((l) => l.warehouse === t.warehouse) ||
          [],
        (l) => l.qty,
      )
    if (!original) return at(stock)
    try {
      return at(calculate({ ...db, entries: db.entries.filter((e) => e.id !== t.id) }).stock)
    } catch {
      return at(stock)
    }
  }, [db, stock, t.product, t.warehouse])
  // Dry run of the whole ledger with the draft: catches backdated shortfalls and gives FIFO cost.
  const check = useMemo(() => {
    if (!t.product || t.product === 'new' || !valid || (buy && !original)) return null
    const entry = { ...t, contact: t.contact === 'new' ? '' : t.contact, to: t.to || '' }
    try {
      const data = {
        ...db,
        entries: original ? entriesOf(db.entries, entry) : [...db.entries, entry],
      }
      return { row: calculate(data).rows.find((r) => r.id === t.id) }
    } catch (e) {
      const ref = 'TX-' + t.id.slice(0, 8).toUpperCase()
      return { error: e.message.replace(ref, 'this ' + type.toLowerCase()) }
    }
  }, [db, t])
  const over = !buy && valid && t.product && qty > available
  function useAll() {
    // Keep bags or tonnes when the stock divides evenly, otherwise switch to kilograms.
    const factor = t.unit === 'bags' ? t.bag : t.unit === 't' ? 1000 : 1,
      exact = available / factor
    const keep = Number.isInteger(exact) && (t.unit !== 'bags' || exact % 1000 === 0)
    const unit = keep ? t.unit : 'kg',
      units = keep ? exact : available
    set({ ...t, unit, units })
    setText({ ...text, units: String(units / 1000) })
  }
  const perKg =
    role && t.rate > 0 && t.unit !== 'kg' && (t.unit === 't' || t.bag > 0)
      ? Math.round(t.rate / (t.unit === 't' ? 1000 : t.bag))
      : 0
  function submit(e) {
    e.preventDefault()
    const data = structuredClone(db),
      entry = { ...t }
    if (type !== 'Transfer') entry.to = ''
    if (t.contact === 'new') {
      entry.contact = id()
      data.contacts.push({ id: entry.contact, name: newContact.trim(), phone: phone.trim(), address: '', role })
    }
    if (t.product === 'new') {
      entry.product = id()
      data.products.push({ id: entry.product, name: newProduct.trim(), threshold: 0 })
    }
    if (original) {
      if (value < sum(original.payments, (p) => p.amount))
        return fail('The total is less than payments already recorded. Correct the payments first.')
      data.entries = entriesOf(db.entries, entry)
    } else {
      if (role && payment !== 'Unpaid') {
        const amount = payment === 'Paid' ? value : val(partial)
        if (payment === 'Partial' && !(amount >= 1))
          return fail('Enter the amount paid, or choose Unpaid.')
        if (payment === 'Partial' && amount >= value)
          return fail('Partial payment must be less than the total. Choose Paid for full payment.')
        entry.payments = [{ id: id(), amount, date: t.date }]
      }
      data.entries.push(entry)
    }
    save(data, type + (original ? ' updated' : ' recorded'))
  }
  const here = db.warehouses.find((w) => w.id === t.warehouse)?.name || 'this warehouse'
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
            change={(warehouse) => patch({ warehouse, to: t.to === warehouse ? '' : t.to })}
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
            <div className={'note full' + (over ? ' warn' : '')} role={over ? 'alert' : undefined}>
              {!db.products.length ? (
                'Record a purchase first to bring stock into your warehouse.'
              ) : !t.product ? (
                'Select a product to see available stock.'
              ) : over ? (
                <span className="pair">
                  <span>
                    Only {weight(available)} available at {here}. Reduce the quantity
                    {available ? '' : ' or choose another warehouse'}.
                  </span>
                  {available > 0 && (
                    <button type="button" className="link" onClick={useAll}>
                      Use all available
                    </button>
                  )}
                </span>
              ) : (
                <span className="pair">
                  <span>
                    Available at {here} · {weight(available)}
                  </span>
                  {available > 0 && valid && qty < available && (
                    <button type="button" className="link" onClick={useAll}>
                      Use all available
                    </button>
                  )}
                </span>
              )}
            </div>
          )}
          <label>
            Quantity
            <input
              {...number('units')}
              step={t.unit === 'bags' ? 1 : 0.001}
              min={t.unit === 'bags' ? 1 : 0.001}
            />
          </label>
          <label>
            Unit
            <Select
              aria-label="Unit"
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
              <input {...number('bag')} max={1000} />
            </label>
          )}
          {role && (
            <>
              <label>
                Price per {t.unit === 'bags' ? 'bag' : t.unit} (₦)
                <input {...number('rate')} />
                {perKg > 0 && <small className="hint">≈ {money(perKg)} per kg</small>}
              </label>
              <label>
                Transport cost (₦)
                <input {...number('fee')} required={false} min="0" />
              </label>
              {!original && (
                <>
                  <label>
                    Payment status
                    <Select
                      aria-label="Payment status"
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
                        inputMode="decimal"
                        step=".01"
                        min=".01"
                        max={value > 1 ? (value - 1) / 100 : undefined}
                        required
                        value={partial}
                        onWheel={stopWheel}
                        onChange={(e) => setPartial(e.target.value)}
                      />
                      {value > 0 && val(partial) > 0 && val(partial) < value && (
                        <small className="hint">Balance {money(value - val(partial))}</small>
                      )}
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
        {check?.error && !over && (
          <div className="note warn" role="alert">
            {check.error}
          </div>
        )}
        <div className="total">
          <span>
            {valid ? weight(qty) : '0 kg'}
            {t.unit !== 'kg' && valid && (
              <small className="hint"> · {quantity(t)}</small>
            )}
          </span>
          {role && <strong>Total · {money(value)}</strong>}
        </div>
        {type === 'Sale' && check?.row && value > 0 && (
          <div className="preview">
            <span>
              Estimated FIFO cost <b>{money(check.row.cost)}</b>
            </span>
            <span>
              Gross profit{' '}
              <b className={check.row.profit < 0 ? 'red' : ''}>{money(check.row.profit)}</b>
              {value > 0 && (
                <small className="hint">
                  {' '}
                  · {num(Math.round((check.row.profit / value) * 1000) / 10)}% margin
                </small>
              )}
            </span>
          </div>
        )}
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
export function Detail({ row }) {
  const { db, rows, open, save, busy } = useApp()
  // The prop is a snapshot; after a payment save (dialog kept open) read the fresh row by id.
  const r = rows.find((x) => x.id === row.id) || row
  const [pay, setPay] = useState(false),
    [amount, setAmount] = useState(String(r.due / 100)),
    [date, setDate] = useState(today())
  const [deleting, setDeleting] = useState(null)
  const original = db.entries.find((e) => e.id === r.id)
  const uses = rows.flatMap((row) =>
    row.sources.filter((l) => l.source.id === r.id).map((l) => ({ ...l, source: row })),
  )
  async function payments(list, message) {
    if (!original) return
    const ok = await save(
      { ...db, entries: entriesOf(db.entries, { ...original, payments: list }) },
      message,
      { keepOpen: true },
    )
    if (ok) {
      setPay(false)
      setDeleting(null)
    }
  }
  function remove() {
    if (deleting === 'transaction')
      save({ ...db, entries: db.entries.filter((e) => e.id !== r.id) }, 'Transaction removed')
    else payments(original.payments.filter((e) => e.id !== deleting), 'Payment removed')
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
                  setAmount(String(r.due / 100))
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
                payments(
                  [...original.payments, { id: id(), date, amount: val(amount) }],
                  'Payment added · ' + money(val(amount)),
                )
              }}
            >
              <div className="fields">
                <label>
                  Payment (₦)
                  <input
                    type="number"
                    inputMode="decimal"
                    min=".01"
                    step=".01"
                    required
                    autoFocus
                    onWheel={stopWheel}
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
              <div className="actions">
                <button type="button" className="btn" onClick={() => setPay(false)}>
                  Cancel
                </button>
                <button disabled={busy} className="btn primary">
                  {busy ? 'Saving…' : 'Save payment'}
                </button>
              </div>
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
            {original && (
              <button
                className="btn"
                onClick={() => open('trade', { type: r.type, copy: original })}
              >
                <Copy />
                Record similar
              </button>
            )}
            <button className="btn" onClick={() => window.print()}>
              <Printer />
              Print
            </button>
            <button
              className="btn primary"
              disabled={!original}
              onClick={() => open('trade', { row: r, type: r.type })}
            >
              <Pencil />
              Edit
            </button>
          </div>
        )}
      </div>
    </Modal>
  )
}
