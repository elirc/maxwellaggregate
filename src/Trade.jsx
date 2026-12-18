import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Pencil, Printer, Trash2, ArrowRight, Plus, Copy } from 'lucide-react'
import { today, id, money, displayDate, grams, total, sum, calculate, num } from './ledger'
import { maxWithdrawal, allUnits } from './ledger'
import { Context, Modal, Submit, Select, useApp, weight, quantity, partners } from './ui'
import { Summary, Status } from './ui'
const entriesOf = (list, entry) => list.map((e) => (e.id === entry.id ? entry : e))
const val = (n) => Math.round(Number(n) * 100)
// Integer fields are stored scaled (units ×1000, prices in kobo); inputs keep the typed text.
const scales = { units: 1000, bag: 1, rate: 100, fee: 100 }
const shown = (t) =>
  Object.fromEntries(Object.entries(scales).map(([k, s]) => [k, t[k] ? String(t[k] / s) : '']))
const stopWheel = (e) => e.currentTarget.blur()
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase()
const refOf = (entryId) => 'TX-' + entryId.slice(0, 8).toUpperCase()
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
  const app = useApp(),
    { db, save, fail } = app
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
  const quantityRef = useRef(),
    shortfallRef = useRef()
  // Any change to the form makes an earlier save error stale.
  const patch = (fields) => {
    fail('')
    set({ ...t, ...fields })
  }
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
  // The most this entry can take at its date, warehouse and product while every later entry (e.g.
  // sales from a transferred lot) still has its stock. An edit keeps its place in entry order.
  // Only recomputed when one of these fields changes, not on each quantity keystroke.
  const dated = /^\d{4}-\d\d-\d\d$/.test(t.date || '')
  const available = useMemo(() => {
    if (buy || !t.product || t.product === 'new' || !t.warehouse || !dated) return 0
    return maxWithdrawal(db, { ...t, contact: '', to: t.to || '' })
  }, [db, buy, dated, t.id, t.type, t.product, t.warehouse, t.to, t.date])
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
      // A transfer too small for what is taken later from its destination: say how much is needed.
      // (Only for later dates; a same-day or earlier shortfall does not depend on this quantity.)
      const later = db.entries.find((x) => x.id === e.entry)?.date > t.date
      const floor =
        type === 'Transfer' && e.warehouse === t.to && later && e.shortfall
          ? ' Transfer at least ' + weight(qty + e.shortfall) + '.'
          : ''
      return { error: friendly(e.message) + floor }
    }
  }, [db, t])
  // Errors name this draft by its reference, which the user has not seen yet.
  function friendly(message) {
    return message && message.replaceAll(refOf(t.id), 'this ' + type.toLowerCase())
  }
  const over = !buy && valid && !!t.product && dated && qty > available
  const here = db.warehouses.find((w) => w.id === t.warehouse)?.name || 'this warehouse'
  const when = t.date && t.date !== today() ? ' on ' + displayDate(t.date) : ''
  function useAll() {
    // Keep whole bags or tonnes when the quantity allows, otherwise switch to kilograms.
    const { unit, units } = allUnits(available, t.unit, t.bag)
    patch({ unit, units })
    setText({ ...text, units: String(units / 1000) })
    quantityRef.current?.focus()
  }
  const perKg =
    role && t.rate > 0 && t.unit !== 'kg' && (t.unit === 't' || t.bag > 0)
      ? Math.round(t.rate / (t.unit === 't' ? 1000 : t.bag))
      : 0
  function submit(e) {
    e.preventDefault()
    // The dry run already knows this would be rejected: point at the explanation instead.
    if (over || check?.error) {
      fail('')
      const note = shortfallRef.current
      note?.scrollIntoView({ block: 'nearest' })
      if (over) quantityRef.current?.focus()
      else note?.focus()
      return
    }
    // Name the clash here; validate() can only say "This name is already in use."
    const taken = (what, name) =>
      `A ${what} named “${name.trim()}” already exists. Select it from the ${what} list instead.`
    if (t.contact === 'new' && db.contacts.some((c) => c.role === role && same(c.name, newContact)))
      return fail(taken(role.toLowerCase(), newContact))
    if (t.product === 'new' && db.products.some((p) => same(p.name, newProduct)))
      return fail(taken('product', newProduct))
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
  const shortId = 'shortfall-' + t.id
  return (
    <Context.Provider value={{ ...app, error: friendly(app.error) }}>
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
              <div
                id={over ? shortId : undefined}
                ref={over ? shortfallRef : undefined}
                className={'note full' + (over ? ' warn' : '')}
                role={over ? 'alert' : undefined}
              >
                {!db.products.length ? (
                  'Record a purchase first to bring stock into your warehouse.'
                ) : !t.product ? (
                  'Select a product to see available stock.'
                ) : !dated ? (
                  'Enter the date to see available stock.'
                ) : over ? (
                  <span className="pair">
                    <span>
                      Only {weight(available)} available at {here}
                      {when}. Reduce the quantity
                      {available ? '' : ' or choose another warehouse or date'}.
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
                      Available at {here}
                      {when} · {weight(available)}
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
                ref={quantityRef}
                aria-describedby={over ? shortId : undefined}
                aria-invalid={over || undefined}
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
            <div className="note warn" role="alert" ref={shortfallRef} tabIndex={-1}>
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
    </Context.Provider>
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
  // Focus handling around the inline confirmation, which replaces the buttons that opened it.
  const opener = useRef(null),
    confirmRef = useRef(),
    addRef = useRef(),
    headingRef = useRef(),
    [refocus, setRefocus] = useState(null)
  useEffect(() => {
    if (deleting) confirmRef.current?.querySelector('button')?.focus()
  }, [deleting])
  useEffect(() => {
    if (!refocus) return
    const back = refocus.target
    ;(back?.isConnected ? back : addRef.current || headingRef.current)?.focus()
  }, [refocus])
  function ask(what, e) {
    opener.current = e.currentTarget
    setPay(false)
    setDeleting(what)
  }
  function cancelDelete() {
    setDeleting(null)
    setRefocus({ target: opener.current })
  }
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
      // The control that was used (Save payment or Remove) is gone: land on Add payment, or the
      // Payments heading when nothing is left to pay.
      setRefocus({ target: null })
      setPay(false)
      setDeleting(null)
    }
    return ok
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
            <h3 ref={headingRef} tabIndex={-1}>
              Payments
            </h3>
            {r.due > 0 && !pay && (
              <button
                ref={addRef}
                className="link"
                onClick={() => {
                  // Each new payment starts from today's date and the current balance.
                  setPay(true)
                  setAmount(String(r.due / 100))
                  setDate(today())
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
                aria-label={'Remove payment of ' + money(p.amount) + ' on ' + displayDate(p.date)}
                onClick={(e) => ask(p.id, e)}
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
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setPay(false)
                    setRefocus({ target: null })
                  }}
                >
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
          <div
            className="confirm"
            role="alertdialog"
            aria-labelledby={'confirm-' + r.id}
            ref={confirmRef}
          >
            <p id={'confirm-' + r.id}>
              Remove this {deleting === 'transaction' ? 'transaction and its payments' : 'payment'}?
              You can undo this right after.
            </p>
            <div className="actions">
              <button className="btn" onClick={cancelDelete}>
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
              onClick={(e) => ask('transaction', e)}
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
